import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { correlationIdFrom, runJob } from "@/lib/jobs/run";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { applyDueAmendmentsAllOrganizations } from "@/lib/contracts/amendments";

// Aplica ao valor mensal dos contratos os aditivos cuja vigência chegou (fuso de cada organização).
// Chamado por cron externo (EasyPanel), 1x/dia logo após 00:00 de Brasília; mesmo segredo do job
// financeiro (FINANCIAL_JOBS_SECRET). Idempotente (applied_at) e registrado em job_runs.
function isValidSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.FINANCIAL_JOBS_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/contract-amendments: FINANCIAL_JOBS_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });

  let run;
  try {
    run = await runJob("contract-amendments", correlationIdFrom(request), async () => {
      const results = await applyDueAmendmentsAllOrganizations();
      return { value: results, outcomes: results.map((r) => ({ organizationId: r.organizationId, processed: r.applied, errorCode: null })) };
    });
  } catch (error) {
    console.error("POST /api/jobs/contract-amendments: falha na execução", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  if (run.alreadyRunning) return NextResponse.json({ success: false, error: "ALREADY_RUNNING" }, { status: 409 });
  return NextResponse.json({ success: true, correlationId: run.correlationId, results: run.value });
}
