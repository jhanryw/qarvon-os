import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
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

  let results;
  try {
    results = await generateRecurringProductionTasksForAllOrganizations();
  } catch (error) {
    console.error("POST /api/jobs/production-recurrence: falha ao listar organizações", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ success: true, checked: results.length, results });
}
