"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { computeScenarios, emptyAssumptions, explainDifferences, SCENARIO_KEYS, type Assumptions, type Mode, type ScenarioKey, type ScenarioSet } from "@/lib/growth/engine";
import { CONFIDENCE, METRICS, type Benchmark } from "@/lib/growth/benchmarks";
import { checkCompatibility, ORIGIN_LABEL, PURPOSE_LABEL, type Purpose } from "@/lib/growth/compat";
import { brl, num } from "@/lib/growth/format";
import { duplicateSimulationAction, saveSimulationAction } from "@/lib/growth/actions";

const LABEL: Record<ScenarioKey, string> = { CONSERVATIVE: "Conservador", BASE: "Base", OPTIMISTIC: "Otimista" };
type NumKey = Exclude<keyof Assumptions, "mode" | "niche" | "subNiche" | "targetKind">;
const FIELDS: Array<{ key: NumKey; label: string; kind: "money" | "rate" | "int" | "days"; modes?: Mode[] }> = [
  { key: "mediaInvestment", label: "Investimento em mídia (R$/mês)", kind: "money", modes: ["INVESTMENT"] },
  { key: "targetRevenue", label: "Meta de receita (R$/mês)", kind: "money", modes: ["TARGET"] },
  { key: "agencyFee", label: "Honorários de marketing (R$/mês)", kind: "money" },
  { key: "cpl", label: "Custo por lead (R$)", kind: "money" },
  { key: "qualificationRate", label: "Taxa de qualificação (%)", kind: "rate" },
  { key: "schedulingRate", label: "Taxa de agendamento (%)", kind: "rate" },
  { key: "showRate", label: "Taxa de comparecimento (%)", kind: "rate" },
  { key: "closeRate", label: "Taxa de fechamento (%)", kind: "rate" },
  { key: "avgTicket", label: "Ticket médio contratado (R$)", kind: "money" },
  { key: "currentRevenue", label: "Receita atual (R$/mês)", kind: "money" },
  { key: "contributionMargin", label: "Margem de contribuição (%)", kind: "rate" },
  { key: "extraCommercialCosts", label: "Custos comerciais adicionais (R$/mês)", kind: "money" },
  { key: "capacitySales", label: "Capacidade (novas vendas/mês)", kind: "int" },
  { key: "conversionDays", label: "Prazo médio de conversão (dias)", kind: "days" },
  { key: "realizedShare", label: "% da receita contratada realizada no horizonte (opcional)", kind: "rate" },
  { key: "receivedShare", label: "% da receita contratada recebida no horizonte (opcional)", kind: "rate" },
];

const money = brl;

export interface SavedSim { id: string; name: string; leadId: string | null; scenarios: ScenarioSet; benchmarkIds: string[]; purpose: Purpose; companyName: string | null; recommendations: string | null; revision: number; archived: boolean; revisions: Array<{ revision: number; createdAt: string }> }

export function Calculator({ benchmarks, leads, initial }: { benchmarks: Benchmark[]; leads: Array<{ id: string; name: string }>; initial: SavedSim | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [set, setSet] = useState<ScenarioSet>(initial?.scenarios ?? { CONSERVATIVE: emptyAssumptions(), BASE: emptyAssumptions(), OPTIMISTIC: emptyAssumptions() });
  const [active, setActive] = useState<ScenarioKey>("BASE");
  const [name, setName] = useState(initial?.name ?? "");
  const [leadId, setLeadId] = useState<string | null>(initial?.leadId ?? null);
  const [used, setUsed] = useState<string[]>(initial?.benchmarkIds ?? []);
  const [purpose, setPurpose] = useState<Purpose>(initial?.purpose ?? "CLIENT_DEMAND");
  const [company, setCompany] = useState(initial?.companyName ?? "");
  const [recs, setRecs] = useState(initial?.recommendations ?? "");
  const [present, setPresent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const results = useMemo(() => computeScenarios(set), [set]);
  const diffs = useMemo(() => explainDifferences(set), [set]);
  const a = set[active];
  const r = results[active];
  const patch = (p: Partial<Assumptions>) => setSet((s) => ({ ...s, [active]: { ...s[active], ...p } }));
  const setMode = (mode: Mode) => setSet((s) => ({ CONSERVATIVE: { ...s.CONSERVATIVE, mode }, BASE: { ...s.BASE, mode }, OPTIMISTIC: { ...s.OPTIMISTIC, mode } }));
  const setNiche = (niche: string) => setSet((s) => ({ CONSERVATIVE: { ...s.CONSERVATIVE, niche: niche || null }, BASE: { ...s.BASE, niche: niche || null }, OPTIMISTIC: { ...s.OPTIMISTIC, niche: niche || null } }));
  const niches = [...new Set(benchmarks.map((b) => b.niche))];
  const nicheBenchmarks = benchmarks.filter((b) => b.niche === (a.niche ?? ""));

  function read(key: NumKey, kind: string): string {
    const v = a[key];
    return v === null ? "" : String(kind === "rate" ? Math.round(v * 10000) / 100 : v);
  }
  function write(key: NumKey, kind: string, raw: string) {
    if (raw.trim() === "") return patch({ [key]: null });
    const n = Number(raw.replace(",", "."));
    patch({ [key]: Number.isFinite(n) ? (kind === "rate" ? n / 100 : n) : null });
  }
  function applyBenchmark(b: Benchmark) {
    const m = METRICS[b.metric];
    patch({ [m.field]: Number(b.value) } as Partial<Assumptions>);
    setUsed((u) => (u.includes(b.id) ? u : [...u, b.id]));
  }
  function copyBase(to: ScenarioKey) { setSet((s) => ({ ...s, [to]: { ...s.BASE } })); }
  function save(asNew: boolean) {
    start(async () => {
      const res = await saveSimulationAction(asNew ? null : (initial?.id ?? null), { name, leadId, benchmarkIds: used, scenarios: set, purpose, companyName: company.trim() || null, recommendations: recs.trim() || null });
      setMsg(res.status === "success" ? "Simulação salva." : (res.message ?? "Erro ao salvar."));
      if (res.status === "success" && res.id && res.id !== initial?.id) router.push(`/growth?sim=${res.id}`);
    });
  }

  const funnel = [["Leads", r.leads], ["Qualificados", r.qualified], ["Agendamentos", r.scheduled], ["Comparecimentos", r.attended], ["Vendas (esperadas)", r.sales]] as const;
  const max = Math.max(1, ...funnel.map(([, v]) => v ?? 0));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da simulação" className="min-w-56 rounded-md border border-border bg-surface px-2 py-1 text-sm" />
        <select value={leadId ?? ""} onChange={(e) => setLeadId(e.target.value || null)} className="rounded-md border border-border bg-surface px-2 py-1 text-sm">
          <option value="">Sem lead vinculado</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <div className="inline-flex overflow-hidden rounded-md border border-border text-sm">
          {(["INVESTMENT", "TARGET"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`px-3 py-1 ${a.mode === m ? "bg-accent text-white" : ""}`}>{m === "INVESTMENT" ? "Investimento → resultado" : "Meta → investimento"}</button>)}
        </div>
        <button onClick={() => setPresent((p) => !p)} className="rounded-md border border-border px-3 py-1 text-sm">{present ? "Editar" : "Modo apresentação"}</button>
        <button disabled={pending || !name.trim() || initial?.archived} onClick={() => save(false)} className="rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50">{initial ? "Salvar nova revisão" : "Salvar"}</button>
        {initial && <a href={`/api/growth/${initial.id}/pdf`} target="_blank" rel="noreferrer" className="rounded-md border border-border px-3 py-1 text-sm">Relatório PDF (última revisão salva)</a>}
        {initial && <button disabled={pending || !name.trim()} onClick={() => save(true)} className="rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50">Salvar como nova</button>}
        {initial && <button disabled={pending} onClick={() => start(async () => { const res = await duplicateSimulationAction(initial.id); if (res.id) router.push(`/growth?sim=${res.id}`); else setMsg(res.message ?? "Erro"); })} className="rounded-md border border-border px-3 py-1 text-sm">Duplicar</button>}
        {msg && <span className="text-xs text-foreground-secondary">{msg}</span>}
      </div>

      <div className="flex gap-1 border-b border-border">
        {SCENARIO_KEYS.map((k) => <button key={k} onClick={() => setActive(k)} className={`px-3 py-1.5 text-sm ${active === k ? "border-b-2 border-accent font-medium" : "text-foreground-secondary"}`}>{LABEL[k]}</button>)}
        {!present && active !== "BASE" && <button onClick={() => copyBase(active)} className="ml-auto text-xs underline">Copiar premissas do Base para {LABEL[active]}</button>}
      </div>

      {!present && (
        <section className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-xs">Nicho<input list="niches" value={a.niche ?? ""} onChange={(e) => setNiche(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /><datalist id="niches">{niches.map((n) => <option key={n} value={n} />)}</datalist></label>
            <label className="text-xs">Subnicho<input value={a.subNiche ?? ""} onChange={(e) => patch({ subNiche: e.target.value || null })} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>
            <label className="text-xs">Empresa (prospect)<input value={company} onChange={(e) => setCompany(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>
            <label className="text-xs">Finalidade<select value={purpose} onChange={(e) => setPurpose(e.target.value as Purpose)} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm">{(Object.keys(PURPOSE_LABEL) as Purpose[]).map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}</select></label>
            {a.mode === "TARGET" && (
              <label className="text-xs">Tipo de meta<select value={a.targetKind} onChange={(e) => patch({ targetKind: e.target.value as Assumptions["targetKind"] })} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm"><option value="INCREMENTAL">Receita incremental</option><option value="TOTAL">Receita total (desconta a atual)</option></select></label>
            )}
            {FIELDS.filter((f) => !f.modes || f.modes.includes(a.mode)).map((f) => (
              <label key={f.key} className="text-xs">{f.label}
                <input inputMode="decimal" value={read(f.key, f.kind)} onChange={(e) => write(f.key, f.kind, e.target.value)} placeholder="não informado" className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" />
              </label>
            ))}
          </div>
          <aside className="space-y-2 text-xs">
            <p className="font-medium">Referências do nicho</p>
            {nicheBenchmarks.length === 0 && <p className="text-foreground-secondary">Nenhuma referência cadastrada para este nicho. Informe as premissas manualmente.</p>}
            {nicheBenchmarks.map((b) => { const compat = checkCompatibility(purpose, b); return (
              <div key={b.id} className={`rounded-md border border-border p-2 ${compat.ok ? "" : "opacity-60"}`}>
                <p>{METRICS[b.metric].label}: <b>{b.value}</b>{b.is_demo && <span className="ml-1 rounded bg-warning/20 px-1">FICTÍCIO</span>}</p>
                <p className="text-foreground-secondary">{ORIGIN_LABEL[b.origin_class]} · {b.source} · {b.period_start && b.period_end ? `${b.period_start} a ${b.period_end}` : b.reference_date} · confiança {CONFIDENCE[b.confidence].toLowerCase()}{b.sample_size ? ` · amostra ${b.sample_size}` : ""}</p>
                <p className="text-foreground-secondary">{b.metric_definition}{b.lead_definition ? ` Lead: ${b.lead_definition}.` : ""}</p>
                {compat.ok ? <button onClick={() => applyBenchmark(b)} className="mt-1 underline">Usar no cenário {LABEL[active]}</button> : <p className="mt-1 text-danger">{compat.reason}</p>}
              </div>); })}
            {used.length > 0 && <p className="text-foreground-secondary">{used.length} referência(s) serão gravadas como snapshot ao salvar.</p>}
          </aside>
        </section>
      )}

      {!present && <label className="block text-xs">Recomendações do responsável comercial (aparecem no relatório; uma por linha)<textarea value={recs} onChange={(e) => setRecs(e.target.value)} rows={3} maxLength={4000} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>}
      {r.warnings.length > 0 && <ul className="space-y-1 text-sm">{r.warnings.map((w, i) => <li key={i} className={`rounded-md border px-3 py-1.5 ${w.code === "OVER_CAPACITY" || w.code === "LOSS" ? "border-danger text-danger" : "border-border text-foreground-secondary"}`}>{w.message}</li>)}</ul>}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Funil projetado — {LABEL[active]} (expectativa matemática, não garantia)</h2>
          {funnel.map(([label, v]) => (
            <div key={label} className="text-sm"><div className="flex justify-between"><span>{label}</span><span>{num(v, 2)}</span></div>
              <div className="h-2 rounded bg-surface-muted"><div className="h-2 rounded bg-accent" style={{ width: `${v === null ? 0 : (v / max) * 100}%` }} /></div></div>
          ))}
          <p className="text-xs text-foreground-secondary">Vendas esperadas arredondadas para baixo: {num(r.salesWholeFloor, 0)} (apenas arredondamento, sem valor estatístico){a.mode === "TARGET" && <> · inteiras necessárias para a meta: <b>{num(r.salesWholeNeeded, 0)}</b></>}</p>
          {r.levers.length > 0 && (
            <div className="text-xs"><p className="font-medium">Alavancas (alteração padronizada, não previsão)</p>
              <ul>{r.levers.map((l) => <li key={l.key}>{l.label} {l.change}: {l.metric === "mediaInvestment" ? "reduz a mídia necessária em" : "melhora o resultado em"} <b>{money(l.benefit)}</b>/mês</li>)}</ul>
              <p className="text-foreground-secondary">Menor taxa nominal: {r.bottlenecks[0]?.stage ?? "—"} (referência; o impacto acima é o critério).</p></div>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {([
            ["Investimento em mídia", money(r.mediaInvestment)], ["Custo total de aquisição", money(r.acquisitionCost)],
            ["Faturamento contratado", money(r.contractedRevenue)], ["Faturamento realizado (competência)", money(r.realizedRevenue)], ["Dinheiro recebido (caixa)", money(r.receivedCash)],
            ["CAC de mídia", money(r.cacMedia)], ["CAC completo estimado", money(r.cacFull)], ["Retorno sobre mídia (contratado)", r.roas === null ? "indisponível" : `${num(r.roas, 2)}x`],
            ["Margem incremental", money(r.contributionMargin)], ["Resultado após custos de aquisição", money(r.netResult)],
            ["Ponto de equilíbrio (vendas)", r.breakEvenSales === null ? "indisponível" : `${num(r.breakEvenSales, 2)} (${r.breakEvenSalesWhole} inteiras)`], ["CPL máximo sustentável", money(r.maxSustainableCpl)],
            ["Receita total projetada", money(r.projectedTotalRevenue)], ["Limite pela capacidade", money(r.maxRevenueWithinCapacity)],
          ] as const).map(([k, v]) => <div key={k} className="rounded-md border border-border p-2"><dt className="text-xs text-foreground-secondary">{k}</dt><dd className={v === "indisponível" ? "text-foreground-muted" : "font-semibold"}>{v}</dd></div>)}
        </dl>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Comparação de cenários</h2>
        <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Indicador</th>{SCENARIO_KEYS.map((k) => <th key={k}>{LABEL[k]}</th>)}</tr></thead>
          <tbody>{([["Leads", (x: typeof r) => num(x.leads, 1)], ["Vendas esperadas", (x: typeof r) => num(x.sales, 2)], ["Contratado", (x: typeof r) => money(x.contractedRevenue)], ["Investimento", (x: typeof r) => money(x.mediaInvestment)], ["CAC completo", (x: typeof r) => money(x.cacFull)], ["Resultado após custos", (x: typeof r) => money(x.netResult)]] as const).map(([label, f]) => (
            <tr key={label} className="border-b border-border"><td className="py-1">{label}</td>{SCENARIO_KEYS.map((k) => <td key={k}>{f(results[k])}</td>)}</tr>))}</tbody></table>
        <p className="mt-2 text-xs text-foreground-secondary">{diffs.length === 0 ? "Os três cenários têm as mesmas premissas." : <>Premissas que diferem entre os cenários: {diffs.map((d) => `${d.key} (${SCENARIO_KEYS.map((k) => d.values[k] ?? "—").join(" / ")})`).join("; ")}.</>}</p>
      </section>
    </div>
  );
}
