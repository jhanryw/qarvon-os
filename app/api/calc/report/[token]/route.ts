import { NextResponse } from "next/server";
import { buildReportModel } from "@/lib/growth/report";
import { renderGrowthReportPdf } from "@/lib/growth/report-pdf";
import { checkRateLimit } from "@/lib/public-forms/rateLimit";
import { clientIp, rpc } from "@/lib/growth/public/http";
import { hashToken, TOKEN_RE } from "@/lib/growth/public/token";
import type { Benchmark } from "@/lib/growth/benchmarks";
import type { Results, ScenarioKey, ScenarioSet } from "@/lib/growth/engine";

const NOT_FOUND = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// Relatório do visitante. Token de 256 bits, com expiração; token inválido, inexistente ou expirado têm resposta idêntica.
// Tentativas por IP são limitadas (proteção contra enumeração).
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!checkRateLimit(`calc:report:${clientIp(request)}`, 20)) return new NextResponse("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return NOT_FOUND();
  const { data, error } = await rpc()("calc_get_report_data", { p_report_hash: hashToken(token) });
  if (error) return new NextResponse("Unavailable", { status: 503, headers: { "Retry-After": "5" } });
  if (!data) return NOT_FOUND();
  const r = data as { company: string | null; created_at: string; engine_version: string; scenarios: ScenarioSet; results: Record<ScenarioKey, Results>; benchmark_snapshot: Benchmark[]; next_steps: string | null };
  const model = buildReportModel({ name: "Diagnóstico de crescimento", companyName: r.company, createdAt: r.created_at, revision: 1, engineVersion: r.engine_version, purpose: "CLIENT_DEMAND",
    recommendations: r.next_steps, scenarios: r.scenarios, results: r.results, benchmarks: r.benchmark_snapshot, recommendationsTitle: "Próximos passos" });
  const pdf = await renderGrowthReportPdf(model);
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="diagnostico-qarvon.pdf"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
