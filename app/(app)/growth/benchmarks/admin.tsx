"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveBenchmarkAction, saveBenchmarkAction } from "@/lib/growth/actions";
import { importOsBenchmarksAction, previewOsBenchmarksAction, setFormCampaignClassAction } from "@/lib/growth/os-import-actions";
import type { Candidate } from "@/lib/growth/os-import";
import { ORIGIN_LABEL } from "@/lib/growth/compat";
import { CONFIDENCE, METRICS, SOURCE_KINDS, type Benchmark, type BenchmarkMetric } from "@/lib/growth/benchmarks";

const empty = { niche: "", sub_niche: "", platform: "", region: "", objective: "", period_start: "", period_end: "", metric: "CPL" as BenchmarkMetric, value: "", metric_definition: "", source_kind: "MANUAL_ASSUMPTION" as keyof typeof SOURCE_KINDS, source: "", reference_date: "", sample_size: "", confidence: "LOW" as keyof typeof CONFIDENCE, is_demo: false, origin_class: "MANUAL" as "MANUAL" | "EXTERNAL_MARKET", lead_definition: "" };
const input = "rounded-md border border-border bg-surface px-2 py-1 text-sm";

export function BenchmarkAdmin({ items, forms }: { items: Benchmark[]; forms: Array<{ id: string; name: string; slug: string; campaign_class: string | null }> }) {
  const router = useRouter();
  const [f, setF] = useState(empty);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const set = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => setF((x) => ({ ...x, [k]: v }));
  const isRate = METRICS[f.metric].kind === "rate";

  function submit() {
    const raw = Number(f.value.replace(",", "."));
    start(async () => {
      const res = await saveBenchmarkAction(null, {
        niche: f.niche, sub_niche: f.sub_niche, platform: f.platform, region: f.region, objective: f.objective, period_start: f.period_start || null, period_end: f.period_end || null,
        metric: f.metric, value: isRate ? raw / 100 : raw, metric_definition: f.metric_definition, source_kind: f.source_kind, source: f.source, reference_date: f.reference_date,
        sample_size: f.sample_size ? Number(f.sample_size) : null, confidence: f.confidence, is_demo: f.is_demo, origin_class: f.origin_class, currency: "BRL", lead_definition: f.lead_definition,
      });
      setMsg(res.status === "success" ? "Referência cadastrada." : (res.message ?? "Erro."));
      if (res.status === "success") { setF(empty); router.refresh(); }
    });
  }

  const [imp, setImp] = useState({ formId: "", from: "", to: "" });
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [impMsg, setImpMsg] = useState<string | null>(null);
  const form = forms.find((x) => x.id === imp.formId);
  const CLASS = { B2B_ACQUISITION: "Aquisição de clientes da Qarvon (B2B)", CLIENT_DEMAND: "Demanda para clientes" } as const;
  return (
    <div className="space-y-5">
      <section className="space-y-2 rounded-md border border-border p-3">
        <h2 className="text-sm font-semibold">Importar do Qarvon OS (Forms + tráfego + CRM)</h2>
        <p className="text-xs text-foreground-secondary">A origem vem da classificação do formulário. CPL de aquisição de clientes da Qarvon (B2B) nunca é sugerido para a demanda de consumidores de um empresário. Sem amostra mínima ou gasto vinculado, a métrica fica indisponível.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select className={input} value={imp.formId} onChange={(e) => { setImp({ ...imp, formId: e.target.value }); setCands(null); }}><option value="">Formulário</option>{forms.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.slug})</option>)}</select>
          {form && <select className={input} value={form.campaign_class ?? ""} onChange={(e) => start(async () => { await setFormCampaignClassAction(form.id, (e.target.value || null) as "B2B_ACQUISITION" | "CLIENT_DEMAND" | null); router.refresh(); })}><option value="">Sem classificação</option><option value="B2B_ACQUISITION">{CLASS.B2B_ACQUISITION}</option><option value="CLIENT_DEMAND">{CLASS.CLIENT_DEMAND}</option></select>}
          <input className={input} type="date" aria-label="De" value={imp.from} onChange={(e) => setImp({ ...imp, from: e.target.value })} />
          <input className={input} type="date" aria-label="Até" value={imp.to} onChange={(e) => setImp({ ...imp, to: e.target.value })} />
          <button disabled={pending || !imp.formId || !imp.from || !imp.to} className="rounded-md border border-border px-3 py-1 text-sm" onClick={() => start(async () => { const r = await previewOsBenchmarksAction(imp); setImpMsg(r.status === "error" ? (r.message ?? "Erro") : null); setCands(r.candidates ?? null); setPick((r.candidates ?? []).filter((c) => c.available).map((c) => c.metric)); })}>Calcular</button>
        </div>
        {cands && (
          <div className="space-y-1 text-sm">
            {cands.map((c) => (
              <label key={c.metric} className="flex items-start gap-2"><input type="checkbox" disabled={!c.available} checked={pick.includes(c.metric)} onChange={(e) => setPick((p) => (e.target.checked ? [...p, c.metric] : p.filter((m) => m !== c.metric)))} />
                <span><b>{METRICS[c.metric].label}</b>: {c.available ? `${c.value} · amostra ${c.sampleSize} · confiança ${CONFIDENCE[c.confidence ?? "LOW"].toLowerCase()}` : <span className="text-foreground-muted">indisponível — {c.reason}</span>}<br /><span className="text-xs text-foreground-secondary">{c.definition}</span></span></label>))}
            <button disabled={pending || !form?.campaign_class || pick.length === 0} className="rounded-md border border-border px-3 py-1 text-sm" onClick={() => { if (confirm(`Importar ${pick.length} referência(s) de "${form?.name}" (${imp.from} a ${imp.to}) como ${form?.campaign_class ? CLASS[form.campaign_class as keyof typeof CLASS] : ""}?`)) start(async () => { const r = await importOsBenchmarksAction({ ...imp, metrics: pick }); setImpMsg(r.status === "success" ? `${r.imported} importada(s), ${r.skipped} já existia(m).` : (r.message ?? "Erro")); router.refresh(); }); }}>Confirmar importação</button>
            {!form?.campaign_class && <p className="text-xs text-danger">Classifique o formulário para importar.</p>}
          </div>
        )}
        {impMsg && <p className="text-xs text-foreground-secondary">{impMsg}</p>}
      </section>
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <input className={input} placeholder="Nicho *" value={f.niche} onChange={(e) => set("niche", e.target.value)} />
        <input className={input} placeholder="Subnicho" value={f.sub_niche} onChange={(e) => set("sub_niche", e.target.value)} />
        <input className={input} placeholder="Plataforma (ex.: Meta)" value={f.platform} onChange={(e) => set("platform", e.target.value)} />
        <input className={input} placeholder="Região" value={f.region} onChange={(e) => set("region", e.target.value)} />
        <input className={input} placeholder="Objetivo da campanha" value={f.objective} onChange={(e) => set("objective", e.target.value)} />
        <input className={input} type="date" aria-label="Início do período" value={f.period_start} onChange={(e) => set("period_start", e.target.value)} />
        <input className={input} type="date" aria-label="Fim do período" value={f.period_end} onChange={(e) => set("period_end", e.target.value)} />
        <select className={input} value={f.metric} onChange={(e) => set("metric", e.target.value as BenchmarkMetric)}>{Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
        <input className={input} placeholder={isRate ? "Valor em % *" : "Valor *"} value={f.value} onChange={(e) => set("value", e.target.value)} />
        <select className={input} value={f.source_kind} onChange={(e) => set("source_kind", e.target.value as keyof typeof SOURCE_KINDS)}>{Object.entries(SOURCE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className={input} placeholder="Fonte *" value={f.source} onChange={(e) => set("source", e.target.value)} />
        <input className={input} type="date" aria-label="Data da referência" value={f.reference_date} onChange={(e) => set("reference_date", e.target.value)} />
        <input className={input} placeholder="Amostra (nº)" value={f.sample_size} onChange={(e) => set("sample_size", e.target.value.replace(/\D/g, ""))} />
        <select className={input} value={f.confidence} onChange={(e) => set("confidence", e.target.value as keyof typeof CONFIDENCE)}>{Object.entries(CONFIDENCE).map(([k, l]) => <option key={k} value={k}>Confiança {l.toLowerCase()}</option>)}</select>
        <input className={`${input} col-span-2`} placeholder="Definição da métrica *" value={f.metric_definition} onChange={(e) => set("metric_definition", e.target.value)} />
        <select className={input} value={f.origin_class} onChange={(e) => set("origin_class", e.target.value as "MANUAL" | "EXTERNAL_MARKET")}><option value="MANUAL">{ORIGIN_LABEL.MANUAL}</option><option value="EXTERNAL_MARKET">{ORIGIN_LABEL.EXTERNAL_MARKET}</option></select>
        <input className={`${input} col-span-2`} placeholder="Definição de lead usada na fonte" value={f.lead_definition} onChange={(e) => set("lead_definition", e.target.value)} />
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_demo} onChange={(e) => set("is_demo", e.target.checked)} />Dado fictício / demonstrativo</label>
        <button disabled={pending} onClick={submit} className="rounded-md border border-border px-3 py-1 text-sm">Cadastrar</button>
        {msg && <span className="text-xs text-foreground-secondary">{msg}</span>}
      </section>
      <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Nicho</th><th>Métrica</th><th>Valor</th><th>Origem / fonte</th><th>Data</th><th>Amostra</th><th>Confiança</th><th /></tr></thead>
        <tbody>{items.map((b) => (
          <tr key={b.id} className={`border-b border-border ${b.archived_at ? "opacity-50" : ""}`}><td className="py-1">{b.niche}{b.sub_niche ? ` / ${b.sub_niche}` : ""}{b.is_demo && <span className="ml-1 rounded bg-warning/20 px-1 text-xs">FICTÍCIO</span>}</td>
            <td title={b.metric_definition}>{METRICS[b.metric].label}</td><td>{b.value}</td><td>{ORIGIN_LABEL[b.origin_class]} · {SOURCE_KINDS[b.source_kind]}: {b.source}</td><td>{b.reference_date}</td><td>{b.sample_size ?? "—"}</td><td>{CONFIDENCE[b.confidence]}</td>
            <td><button className="underline" onClick={() => start(async () => { await archiveBenchmarkAction(b.id, !b.archived_at); router.refresh(); })}>{b.archived_at ? "Restaurar" : "Arquivar"}</button></td></tr>))}</tbody></table>
    </div>
  );
}
