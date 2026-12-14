import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { correlationIdFrom, runJob } from "@/lib/jobs/run";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { generateRecurringProductionTasksForAllOrganizations } from "@/lib/production/recurrence";

// Geração periódica de tarefas recorrentes de produção — mesmo padrão de
// autenticação e isolamento de falha por organização de
// /api/jobs/meta-marketing-sync e /api/jobs/financial-generation. Este
// endpoint NÃO é um agendador: é o que um agendador EXTERNO (cron do
// EasyPanel) chama periodicamente. Idempotência real está no índice único
// (recurrence_source_task_id, recurrence_anchor_date) — ver migration
// 20261209100000 e lib/production/recurrence.ts.
//
// Frequência recomendada: 1x/dia. Rodar mais de uma vez no mesmo dia é
// inócuo (nunca duplica), só redundante.
function isValidSecret(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  if (receivedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function POST(request: Request) {
  const secret = process.env.PRODUCTION_JOBS_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/production-recurrence: PRODUCTION_JOBS_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  let run;
  try {
    run = await runJob("production-recurrence", correlationIdFrom(request), async () => {
      const results = await generateRecurringProductionTasksForAllOrganizations();
      return {
        value: results,
        outcomes: results.map((r) => ({
          organizationId: r.organizationId,
          processed: r.created,
          errorCode: r.error ? "ORGANIZATION_FAILED" : null,
        })),
      };
    });
  } catch (error) {
    console.error("POST /api/jobs/production-recurrence: falha na execução", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  if (run.alreadyRunning) {
    return NextResponse.json({ success: false, error: "ALREADY_RUNNING" }, { status: 409 });
  }

  const results = run.value!;
  return NextResponse.json({ success: true, correlationId: run.correlationId, checked: results.length, results });
}
