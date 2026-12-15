import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { buildReportModel } from "@/lib/growth/report";
import { renderGrowthReportPdf } from "@/lib/growth/report-pdf";
import type { RevisionRow } from "@/lib/growth/queries";

// Relatório do prospect: construído a partir da REVISÃO salva (o que foi apresentado). Cada exportação é registrada.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("growth");
    const { id } = await params;
    const simId = z.string().uuid().parse(id);
    const revParam = new URL(request.url).searchParams.get("rev");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
    const db = (await createClient()) as any;
    let q = db.from("growth_simulation_revisions").select("*").eq("simulation_id", simId).order("revision", { ascending: false }).limit(1);
    if (revParam) q = db.from("growth_simulation_revisions").select("*").eq("simulation_id", simId).eq("revision", z.coerce.number().int().positive().parse(revParam)).limit(1);
    const { data } = await q;
    const rev = (data?.[0] ?? null) as (RevisionRow & { simulation_id: string }) | null;
    if (!rev) return NextResponse.json({ message: "Simulação não encontrada." }, { status: 404 });
    const model = buildReportModel({ name: rev.name, companyName: rev.company_name, createdAt: rev.created_at, revision: rev.revision, engineVersion: rev.engine_version, purpose: rev.purpose,
      recommendations: rev.recommendations, scenarios: rev.scenarios, results: rev.results, benchmarks: rev.benchmark_snapshot });
    const pdf = await renderGrowthReportPdf(model);
    await db.rpc("record_growth_report_export", { p_id: simId, p_revision: rev.revision });
    return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="diagnostico-${simId.slice(0, 8)}-r${rev.revision}.pdf"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ message: "Parâmetros inválidos." }, { status: 400 });
    if (e instanceof AppError && e.code === "FORBIDDEN") return NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    console.error("GET /api/growth/[id]/pdf: erro inesperado");
    return NextResponse.json({ message: "Falha ao gerar o PDF." }, { status: 500 });
  }
}
