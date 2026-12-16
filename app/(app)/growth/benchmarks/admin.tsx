"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveBenchmarkAction, benchmarkHistoryAction, createNicheAction, importBenchmarksAction, saveBenchmarkAction, setBenchmarkPublicAction, type ImportResult } from "@/lib/growth/actions";
import { toCsv } from "@/lib/growth/import";
import { FUNNELS, normalize, searchNiches } from "@/lib/growth/niches";
import { isStale } from "@/lib/growth/select";
import type { BenchmarkRevision } from "@/lib/growth/queries";
import { importOsBenchmarksAction, previewOsBenchmarksAction, setFormCampaignClassAction } from "@/lib/growth/os-import-actions";
import type { Candidate } from "@/lib/growth/os-import";
import { ORIGIN_LABEL } from "@/lib/growth/compat";
import { CONFIDENCE, CONVERSION_TYPES, isHypothesis, METRICS, SOURCE_KINDS, type Benchmark, type BenchmarkMetric, type ConversionType, type Niche } from "@/lib/growth/benchmarks";

const empty = { niche: "", sub_niche: "", platform: "", region: "", objective: "", period_start: "", period_end: "", metric: "CPL" as BenchmarkMetric, value: "", metric_definition: "", source_kind: "MANUAL_ASSUMPTION" as keyof typeof SOURCE_KINDS, source: "", reference_date: "", sample_size: "", confidence: "LOW" as keyof typeof CONFIDENCE, is_demo: false, origin_class: "MANUAL" as "MANUAL" | "EXTERNAL_MARKET", lead_definition: "", value_low: "", value_high: "", conversion_type: "" as "" | ConversionType, business_model: "", source_url: "", methodology: "", reviewed_at: "", is_approximation: false, is_preferred: false, suggested_target: "" };

const ROWS = 200;

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
const exportRows = (items: Benchmark[]) => items.map((b) => ({ ...b }) as unknown as Record<string, unknown>);
const TEMPLATE = [{ niche: "Moda feminina", metric: "CPL", platform: "Meta", conversion_type: "LEAD", source_kind: "MARKET_RESEARCH", origin_class: "EXTERNAL_MARKET", confidence: "LOW" }];
const num = (v: string | null | undefined, rate: boolean) => (v == null ? "" : String(rate ? Math.round(Number(v) * 1e6) / 1e4 : Number(v)).replace(".", ","));
const input = "rounded-md border border-border bg-surface px-2 py-1 text-sm";

export function BenchmarkAdmin({ items, niches, forms }: { items: Benchmark[]; niches: Niche[]; forms: Array<{ id: string; name: string; slug: string; campaign_class: string | null }> }) {
  const router = useRouter();
  const [f, setF] = useState(empty);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const set = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => setF((x) => ({ ...x, [k]: v }));
  const isRate = METRICS[f.metric].kind === "rate";
  const toValue = (raw: string) => { if (!raw.trim()) return null; const n = Number(raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw); return isRate ? n / 100 : n; };
  const [editing, setEditing] = useState<string | null>(null);
  function edit(b: Benchmark) {
    const rate = METRICS[b.metric].kind === "rate";
    setEditing(b.id); setMsg(null);
    setF({ ...empty, niche: b.niche, sub_niche: b.sub_niche ?? "", platform: b.platform ?? "", region: b.region ?? "", objective: b.objective ?? "", period_start: b.period_start ?? "", period_end: b.period_end ?? "",
      metric: b.metric, value: num(b.value, rate), value_low: num(b.value_low, rate), value_high: num(b.value_high, rate), metric_definition: b.metric_definition, source_kind: b.source_kind, source: b.source,
      reference_date: b.reference_date, sample_size: b.sample_size ? String(b.sample_size) : "", confidence: b.confidence, is_demo: b.is_demo, origin_class: b.origin_class === "EXTERNAL_MARKET" ? "EXTERNAL_MARKET" : "MANUAL",
      lead_definition: b.lead_definition ?? "", conversion_type: b.conversion_type ?? "", business_model: b.business_model ?? "", source_url: b.source_url ?? "", methodology: b.methodology ?? "",
      reviewed_at: b.reviewed_at ?? "", is_approximation: !!b.is_approximation, is_preferred: !!b.is_preferred, suggested_target: num(b.suggested_target, false) });
    document.getElementById("benchmark-form")?.scrollIntoView({ behavior: "smooth" });
  }
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("");
  const [metric, setMetric] = useState("");
  const [only, setOnly] = useState<"" | "stale" | "archived">("");
  const shown = useMemo(() => items.filter((b) => {
    const synonyms = niches.find((n) => normalize(n.name) === normalize(b.niche))?.synonyms ?? [];
    return (!query || normalize([b.niche, b.sub_niche, b.source, ...synonyms].join(" ")).includes(normalize(query)))
      && (!platform || b.platform === platform) && (!metric || b.metric === metric)
      && (only === "archived" ? !!b.archived_at : !b.archived_at && (only !== "stale" || isStale(b)));
  }), [items, niches, query, platform, metric, only]);
  const uncovered = useMemo(() => { const has = new Set(items.filter((b) => !b.archived_at && !b.is_demo).map((b) => normalize(b.niche))); return searchNiches(niches.filter((n) => !has.has(normalize(n.name))), query, 2000); }, [items, niches, query]);
  const [history, setHistory] = useState<{ id: string; rows: BenchmarkRevision[] } | null>(null);
  const [file, setFile] = useState("");
  const [batch, setBatch] = useState<ImportResult | null>(null);
  const [niche, setNiche] = useState({ name: "", category: "", synonyms: "", funnel_model: "GENERIC" });

  function submit() {
    start(async () => {
      const res = await saveBenchmarkAction(editing, {
        niche: f.niche, sub_niche: f.sub_niche, platform: f.platform, region: f.region, objective: f.objective, period_start: f.period_start || null, period_end: f.period_end || null,
        metric: f.metric, value: toValue(f.value) ?? (toValue(f.value_low) !== null && toValue(f.value_high) !== null ? (toValue(f.value_low)! + toValue(f.value_high)!) / 2 : NaN),
        is_midpoint: !f.value.trim(), value_low: toValue(f.value_low), value_high: toValue(f.value_high),
        metric_definition: f.metric_definition, source_kind: f.source_kind, source: f.source, reference_date: f.reference_date,
        sample_size: f.sample_size ? Number(f.sample_size) : null, confidence: f.confidence, is_demo: f.is_demo, origin_class: f.origin_class, currency: "BRL", lead_definition: f.lead_definition,
        conversion_type: f.conversion_type || null, business_model: f.business_model, source_url: f.source_url, methodology: f.methodology, reviewed_at: f.reviewed_at || null,
        is_approximation: f.is_approximation, is_preferred: f.is_preferred,
        suggested_target: f.suggested_target.trim() ? Number(f.suggested_target.includes(",") ? f.suggested_target.replace(/\./g, "").replace(",", ".") : f.suggested_target) : null,
      });
      setMsg(res.status === "success" ? (editing ? "Nova versão salva. Reaprove o uso público se o número mudou." : "Referência cadastrada.") : (res.message ?? "Erro."));
      if (res.status === "success") { setF(empty); setEditing(null); router.refresh(); }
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
      <section id="benchmark-form" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <h2 className="col-span-full text-sm font-semibold">{editing ? "Editar referência (gera nova versão)" : "Nova referência"}</h2>
        <input className={input} placeholder="Nicho *" list="bm-niches" value={f.niche} onChange={(e) => set("niche", e.target.value)} /><datalist id="bm-niches">{niches.map((n) => <option key={n.id} value={n.name} />)}</datalist>
        <input className={input} placeholder="Subnicho" value={f.sub_niche} onChange={(e) => set("sub_niche", e.target.value)} />
        <input className={input} placeholder="Plataforma (ex.: Meta)" value={f.platform} onChange={(e) => set("platform", e.target.value)} />
        <input className={input} placeholder="Região" value={f.region} onChange={(e) => set("region", e.target.value)} />
        <input className={input} placeholder="Objetivo da campanha" value={f.objective} onChange={(e) => set("objective", e.target.value)} />
        <input className={input} type="date" aria-label="Início do período" value={f.period_start} onChange={(e) => set("period_start", e.target.value)} />
        <input className={input} type="date" aria-label="Fim do período" value={f.period_end} onChange={(e) => set("period_end", e.target.value)} />
        <select className={input} value={f.metric} onChange={(e) => set("metric", e.target.value as BenchmarkMetric)}>{Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
        <input className={input} placeholder={isRate ? "Valor central em %" : "Valor central"} value={f.value} onChange={(e) => set("value", e.target.value)} />
        <input className={input} placeholder="Faixa inferior" value={f.value_low} onChange={(e) => set("value_low", e.target.value)} />
        <input className={input} placeholder="Faixa superior" value={f.value_high} onChange={(e) => set("value_high", e.target.value)} />
        <select className={input} aria-label="Tipo de conversão" value={f.conversion_type} onChange={(e) => set("conversion_type", e.target.value as "" | ConversionType)}><option value="">Tipo de conversão</option>{Object.entries(CONVERSION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className={input} placeholder="Meta operacional sugerida (R$)" value={f.suggested_target} onChange={(e) => set("suggested_target", e.target.value)} />
        <input className={input} placeholder="Modelo de negócio" value={f.business_model} onChange={(e) => set("business_model", e.target.value)} />
        <input className={input} placeholder="URL da fonte" value={f.source_url} onChange={(e) => set("source_url", e.target.value)} />
        <input className={input} placeholder="Metodologia" value={f.methodology} onChange={(e) => set("methodology", e.target.value)} />
        <label className="text-xs">Última revisão<input className={`${input} mt-1 w-full`} type="date" value={f.reviewed_at} onChange={(e) => set("reviewed_at", e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_preferred} onChange={(e) => set("is_preferred", e.target.checked)} />Referência vigente (prioritária)</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_approximation} onChange={(e) => set("is_approximation", e.target.checked)} />Aproximação de segmento relacionado</label>
        <select className={input} value={f.source_kind} onChange={(e) => set("source_kind", e.target.value as keyof typeof SOURCE_KINDS)}>{Object.entries(SOURCE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className={input} placeholder="Fonte *" value={f.source} onChange={(e) => set("source", e.target.value)} />
        <input className={input} type="date" aria-label="Data da referência" value={f.reference_date} onChange={(e) => set("reference_date", e.target.value)} />
        <input className={input} placeholder="Amostra (nº)" value={f.sample_size} onChange={(e) => set("sample_size", e.target.value.replace(/\D/g, ""))} />
        <select className={input} value={f.confidence} onChange={(e) => set("confidence", e.target.value as keyof typeof CONFIDENCE)}>{Object.entries(CONFIDENCE).map(([k, l]) => <option key={k} value={k}>Confiança {l.toLowerCase()}</option>)}</select>
        <input className={`${input} col-span-2`} placeholder="Definição da métrica *" value={f.metric_definition} onChange={(e) => set("metric_definition", e.target.value)} />
        <select className={input} value={f.origin_class} onChange={(e) => set("origin_class", e.target.value as "MANUAL" | "EXTERNAL_MARKET")}><option value="MANUAL">{ORIGIN_LABEL.MANUAL}</option><option value="EXTERNAL_MARKET">{ORIGIN_LABEL.EXTERNAL_MARKET}</option></select>
        <input className={`${input} col-span-2`} placeholder="Definição de lead usada na fonte" value={f.lead_definition} onChange={(e) => set("lead_definition", e.target.value)} />
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_demo} onChange={(e) => set("is_demo", e.target.checked)} />Dado fictício / demonstrativo</label>
        <button disabled={pending} onClick={submit} className="rounded-md border border-border px-3 py-1 text-sm">{editing ? "Salvar nova versão" : "Cadastrar"}</button>
        {editing && <button onClick={() => { setEditing(null); setF(empty); }} className="text-sm underline">Cancelar edição</button>}
        {msg && <span className="text-xs text-foreground-secondary">{msg}</span>}
      </section>
      <section className="space-y-2 rounded-md border border-border p-3">
        <h2 className="text-sm font-semibold">Importar em lote (CSV ou JSON)</h2>
        <p className="text-xs text-foreground-secondary">Taxas em porcentagem. Só a faixa informada vira ponto médio marcado como hipótese. Linhas repetidas não duplicam; valores novos geram nova versão. Nada importado fica público sem aprovação.</p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button className="underline" onClick={() => download("modelo-referencias.csv", toCsv(TEMPLATE), "text/csv")}>Modelo CSV</button>
          <button className="underline" onClick={() => download("modelo-referencias.json", JSON.stringify(TEMPLATE.map((t) => ({ ...t, value: "", value_low: "", value_high: "", source: "", source_url: "", reference_date: "", metric_definition: "" })), null, 2), "application/json")}>Modelo JSON</button>
          <input type="file" accept=".csv,.json,text/csv,application/json" aria-label="Arquivo de referências" onChange={async (e) => { const chosen = e.target.files?.[0]; if (!chosen) return; const text = await chosen.text(); setFile(text); start(async () => setBatch(await importBenchmarksAction(text, false))); }} />
          <button disabled={pending || !file || !batch?.valid || !!batch.errors?.length} className="rounded-md border border-border px-3 py-1 disabled:opacity-50" onClick={() => start(async () => { const r = await importBenchmarksAction(file, true); setBatch(r); if (r.status === "success") { setFile(""); router.refresh(); } })}>Confirmar importação</button>
        </div>
        {batch && <div className="text-xs">{batch.total !== undefined && <p>{batch.valid} de {batch.total} linha(s) válidas{batch.newNiches ? `, ${batch.newNiches} nicho(s) novo(s)` : ""}.</p>}{batch.message && <p className={batch.status === "error" ? "text-danger" : ""}>{batch.message}</p>}<ul className="text-danger">{batch.errors?.map((e) => <li key={e.line}>Linha {e.line}: {e.error}</li>)}</ul></div>}
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <input className={input} placeholder="Pesquisar nicho, sinônimo ou fonte" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className={input} aria-label="Plataforma" value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">Todas as plataformas</option>{[...new Set(items.map((b) => b.platform).filter((p): p is string => !!p))].map((p) => <option key={p}>{p}</option>)}</select>
        <select className={input} aria-label="Métrica" value={metric} onChange={(e) => setMetric(e.target.value)}><option value="">Todas as métricas</option>{Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
        <select className={input} aria-label="Situação" value={only} onChange={(e) => setOnly(e.target.value as typeof only)}><option value="">Ativas</option><option value="stale">Vencidas (mais de 12 meses)</option><option value="archived">Arquivadas</option></select>
        <button className="text-sm underline" onClick={() => download("referencias.csv", toCsv(exportRows(shown)), "text/csv")}>Exportar CSV</button>
        <button className="text-sm underline" onClick={() => download("referencias-completo.json", JSON.stringify(shown, null, 2), "application/json")}>Exportar JSON completo</button>
      </section>
      <div className="overflow-x-auto">
        <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Nicho</th><th>Métrica</th><th>Valor (faixa)</th><th>Plataforma</th><th>Origem / fonte</th><th>Data</th><th>Amostra</th><th>Confiança</th><th>Pública</th><th /></tr></thead>
          <tbody>{shown.slice(0, ROWS).map((b) => { const rate = METRICS[b.metric].kind === "rate", unit = rate ? "%" : ""; return (
            <tr key={b.id} className="border-b border-border align-top"><td className="py-1">{b.niche}{b.sub_niche ? ` / ${b.sub_niche}` : ""}{b.is_demo && <span className="ml-1 rounded bg-warning/20 px-1 text-xs">FICTÍCIO</span>}{b.is_preferred && <span className="ml-1 text-xs text-accent">vigente</span>}{isHypothesis(b) && <span className="ml-1 rounded bg-warning/20 px-1 text-xs">estimativa</span>}{isStale(b) && <span className="ml-1 rounded bg-warning/20 px-1 text-xs">vencida</span>}</td>
              <td title={b.metric_definition}>{METRICS[b.metric].label}</td><td>{num(b.value, rate)}{unit}{b.value_low != null && b.value_high != null ? ` (${num(b.value_low, rate)}–${num(b.value_high, rate)}${unit})` : ""}{b.is_midpoint ? " · ponto médio" : ""}{b.suggested_target ? <span className="block text-xs text-foreground-secondary">meta sugerida {num(b.suggested_target, false)}</span> : null}</td><td>{b.platform ?? "—"}</td>
              <td>{ORIGIN_LABEL[b.origin_class]} · {b.source_url ? <a className="underline" href={b.source_url} target="_blank" rel="noreferrer">{b.source}</a> : b.source}</td><td>{b.reference_date}</td><td>{b.sample_size ?? "—"}</td><td>{CONFIDENCE[b.confidence]}</td>
              <td><input type="checkbox" aria-label="Aprovada para uso público" checked={b.public_approved} disabled={pending || !!b.archived_at} onChange={(e) => start(async () => { const r = await setBenchmarkPublicAction(b.id, e.target.checked); setMsg(r.message ?? null); router.refresh(); })} /></td>
              <td className="space-x-2 whitespace-nowrap">
                {!b.import_ref && !b.archived_at && <button className="underline" onClick={() => edit(b)}>Editar</button>}
                <button className="underline" onClick={() => start(async () => setHistory({ id: b.id, rows: await benchmarkHistoryAction(b.id) }))}>Histórico</button>
                <button className="underline" onClick={() => start(async () => { await archiveBenchmarkAction(b.id, !b.archived_at); router.refresh(); })}>{b.archived_at ? "Restaurar" : "Arquivar"}</button>
                {history?.id === b.id && <ul className="mt-1 whitespace-normal text-xs text-foreground-secondary">{history.rows.length === 0 && <li>Sem versões anteriores.</li>}{history.rows.map((h) => <li key={h.version}>v{h.version} · {new Date(h.changed_at).toLocaleDateString("pt-BR")} · {num(h.data.value, rate)}{unit} · {h.data.source}</li>)}</ul>}
              </td></tr>); })}</tbody></table>
        {shown.length > ROWS && <p className="py-2 text-xs text-foreground-secondary">Mostrando {ROWS} de {shown.length}. Pesquise o nicho ou filtre; a exportação inclui todas.</p>}
        {shown.length === 0 && <p className="py-3 text-sm text-foreground-secondary">Nenhuma referência neste filtro.</p>}
      </div>

      <details className="rounded-md border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Cobertura: {uncovered.length} de {niches.length} nicho(s) sem referência{query ? " neste filtro" : ""}</summary>
        <p className="mt-2 text-xs text-foreground-secondary">{uncovered.map((n) => n.name).join(" · ") || "Todos cobertos."}</p></details>
      <details className="rounded-md border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">Novo nicho</summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input className={input} placeholder="Nome *" value={niche.name} onChange={(e) => setNiche({ ...niche, name: e.target.value })} />
          <input className={input} placeholder="Categoria *" list="bm-categories" value={niche.category} onChange={(e) => setNiche({ ...niche, category: e.target.value })} /><datalist id="bm-categories">{[...new Set(niches.map((n) => n.category))].map((c) => <option key={c} value={c} />)}</datalist>
          <input className={input} placeholder="Sinônimos, separados por vírgula" value={niche.synonyms} onChange={(e) => setNiche({ ...niche, synonyms: e.target.value })} />
          <select className={input} aria-label="Funil" value={niche.funnel_model} onChange={(e) => setNiche({ ...niche, funnel_model: e.target.value })}>{Object.entries(FUNNELS).map(([k, v]) => <option key={k} value={k}>{v.label}: {v.steps}</option>)}</select>
          <button disabled={pending} className="rounded-md border border-border px-3 py-1 text-sm" onClick={() => start(async () => { const r = await createNicheAction({ ...niche, funnel_model: niche.funnel_model as "GENERIC", synonyms: niche.synonyms.split(",").map((x) => x.trim()).filter(Boolean) }); setMsg(r.status === "success" ? "Nicho criado." : (r.message ?? "Erro.")); if (r.status === "success") { setNiche({ name: "", category: "", synonyms: "", funnel_model: "GENERIC" }); router.refresh(); } })}>Criar</button>
        </div></details>
    </div>
  );
}
