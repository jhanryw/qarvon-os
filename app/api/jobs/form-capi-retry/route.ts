import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { correlationIdFrom, runJob } from "@/lib/jobs/run";
import { extractBearerToken } from "@/lib/integrations/leads/auth";
import { retryFailedFormMetaEvents } from "@/lib/public-forms/meta-capi";

// Reenvia à Meta (CAPI) marcos de formulário com falha (≤ 5 tentativas). Cron externo a cada 15 min; segredo FINANCIAL_JOBS_SECRET.
// Idempotente (event_id determinístico; SENT nunca reenvia) e registrado em job_runs.
function isValidSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.FINANCIAL_JOBS_SECRET;
  if (!secret) {
    console.error("POST /api/jobs/form-capi-retry: FINANCIAL_JOBS_SECRET não configurado");
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token || !isValidSecret(token, secret)) return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });

  let run;
  try {
    run = await runJob("form-capi-retry", correlationIdFrom(request), async () => {
      const results = await retryFailedFormMetaEvents();
      return { value: results, outcomes: results.map((r) => ({ organizationId: r.organizationId, processed: r.processed, errorCode: null })) };
    });
  } catch (error) {
    console.error("POST /api/jobs/form-capi-retry: falha na execução", error);
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR" }, { status: 500 });
  }
  if (run.alreadyRunning) return NextResponse.json({ success: false, error: "ALREADY_RUNNING" }, { status: 409 });
  return NextResponse.json({ success: true, correlationId: run.correlationId, results: run.value });
}
