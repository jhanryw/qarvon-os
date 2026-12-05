import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { generateFinancialRecordsForAllOrganizations } from "@/lib/finance/mutations";

// Geração periódica de mensalidades contratuais (receivables) e despesas
// recorrentes (payables) entre todas as organizações — mesmo padrão de
// app/api/jobs/meta-marketing-sync: este endpoint NÃO é um agendador, é o
// que um agendador EXTERNO (cron do EasyPanel) chama periodicamente.
// Idempotência real está no índice único parcial de cada tabela
// (contract_id+competence_date / recurring_expense_template_id+competence_date
// com upsert+ignoreDuplicates, lib/finance/mutations.ts) — chamar este
// endpoint mais de uma vez no mesmo mês nunca duplica uma cobrança.
//
// Frequência recomendada: 1x/dia (gerar "hoje" é suficiente; só a
// competência do mês atual é considerada, então rodar várias vezes por
// dia é inócuo, não incorreto).
function isValidSecret(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  if (receivedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function POST(request: Request) {
  const secret = process.env.FINANCIAL_JOBS_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/financial-generation: FINANCIAL_JOBS_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  let results;
  try {
    results = await generateFinancialRecordsForAllOrganizations();
  } catch (error) {
    console.error("POST /api/jobs/financial-generation: falha ao listar organizações", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ success: true, checked: results.length, results });
}
