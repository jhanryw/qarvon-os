import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { correlationIdFrom, runJob } from "@/lib/jobs/run";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { syncSanttorini } from "@/lib/external-kpis/sync";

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
  const secret = process.env.SANTTORINI_JOBS_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/santtorini-kpis: SANTTORINI_JOBS_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  let run;
  try {
    run = await runJob("santtorini-kpis", correlationIdFrom(request), async () => {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      const results = await syncSanttorini({ from: `${today.slice(0, 8)}01`, to: today });
      return {
        value: results,
        outcomes: results.map((r) => ({
          organizationId: r.organizationId,
          processed: r.processed,
          errorCode: r.errorCode,
        })),
      };
    });
  } catch (error) {
    console.error("POST /api/jobs/santtorini-kpis: falha na execução", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  if (run.alreadyRunning) {
    return NextResponse.json({ success: false, error: "ALREADY_RUNNING" }, { status: 409 });
  }

  const results = run.value!;
  return NextResponse.json({ success: true, correlationId: run.correlationId, checked: results.length, results });
}
