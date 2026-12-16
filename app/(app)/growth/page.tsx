import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { can, type UserRole } from "@/lib/auth/permissions";
import { listBenchmarks, listLeadOptions, listNiches, listRevisions, listSimulations } from "@/lib/growth/queries";
import { Calculator } from "./calculator";
import { HistoryTable } from "./history";

export const dynamic = "force-dynamic";

export default async function GrowthPage({ searchParams }: { searchParams: Promise<{ sim?: string; rev?: string; arquivadas?: string }> }) {
  const { profile } = await requirePageAccess("growth");
  const { sim, rev, arquivadas } = await searchParams;
  const [benchmarks, leads, sims, niches] = await Promise.all([listBenchmarks(), listLeadOptions(), listSimulations(), listNiches()]);
  const current = sims.find((s) => s.id === sim) ?? null;
  const revisions = current ? await listRevisions(current.id) : [];
  // abrir uma revisão antiga carrega as premissas dela como rascunho; salvar gera uma NOVA revisão
  const chosen = current && rev ? revisions.find((r) => r.revision === Number(rev)) : null;
  const source = chosen ?? current;
  const showArchived = arquivadas === "1";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Growth Calculator</h1>
        <div className="flex flex-wrap gap-3 text-sm"><Link href="/growth" className="underline">Nova simulação</Link>{can(profile.role as UserRole, "growth.benchmarks") && <><Link href="/growth/benchmarks" className="underline">Biblioteca de referências</Link><Link href="/growth/publica" className="underline">Calculadora pública</Link></>}</div>
      </div>
      <p className="text-xs text-foreground-secondary">Projeções são expectativas matemáticas a partir das premissas informadas — não resultados garantidos. Nada aqui gera contratos, cobranças ou lançamentos financeiros.</p>
      {chosen && <p className="rounded-md border border-border px-3 py-1.5 text-xs">Premissas da revisão {chosen.revision} carregadas como rascunho. Salvar cria uma nova revisão; as anteriores permanecem intactas.</p>}
      <Calculator key={`${current?.id ?? "new"}-${chosen?.revision ?? "cur"}`} benchmarks={benchmarks} niches={niches} leads={leads}
        initial={current && source ? { id: current.id, name: source.name, leadId: source.lead_id, scenarios: source.scenarios, benchmarkIds: source.benchmark_snapshot.map((b) => b.id), purpose: source.purpose, companyName: source.company_name,
          recommendations: source.recommendations, revision: current.revision, archived: !!current.archived_at, revisions: revisions.map((r) => ({ revision: r.revision, createdAt: r.created_at })) } : null} />
      {current && revisions.length > 0 && (
        <section><h2 className="mb-1 text-sm font-semibold">Revisões desta simulação</h2>
          <ul className="text-sm">{revisions.map((r) => <li key={r.revision}>Revisão {r.revision} · {new Date(r.created_at).toLocaleString("pt-BR")} · motor {r.engine_version} · <Link className="underline" href={`/growth?sim=${current.id}&rev=${r.revision}`}>abrir como rascunho</Link> · <a className="underline" href={`/api/growth/${current.id}/pdf?rev=${r.revision}`} target="_blank" rel="noreferrer">PDF</a></li>)}</ul></section>
      )}
      <HistoryTable showArchived={showArchived}
        sims={sims.filter((s) => showArchived || !s.archived_at).map((s) => ({ id: s.id, name: s.name, mode: s.mode, niche: s.niche, updatedAt: s.updated_at, engine: s.engine_version, refs: s.benchmark_snapshot.length, leadId: s.lead_id, revision: s.revision, archived: !!s.archived_at, company: s.company_name }))} leads={leads} />
    </div>
  );
}
