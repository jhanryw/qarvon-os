"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { computeScenarios, emptyAssumptions, explainDifferences, SCENARIO_KEYS, type Assumptions, type Mode, type ScenarioKey, type ScenarioSet, type EntryUnit } from "@/lib/growth/engine";
import { CONFIDENCE, isHypothesis, METRICS, PLANNING_LABEL, type Benchmark, type Niche } from "@/lib/growth/benchmarks";
import { checkCompatibility, ORIGIN_LABEL, PURPOSE_LABEL, type Purpose } from "@/lib/growth/compat";
import { brl, num } from "@/lib/growth/format";
import { duplicateSimulationAction, saveSimulationAction } from "@/lib/growth/actions";
import { ENTRY_LABEL, FUNNELS, normalize, searchNiches } from "@/lib/growth/niches";
import { assumptionsFrom, availableEntries, forNiche, isStale, pickedList, pickFor, scenariosFrom, type Picked } from "@/lib/growth/select";

const LABEL: Record<ScenarioKey, string> = { CONSERVATIVE: "Conservador", BASE: "Base", OPTIMISTIC: "Otimista" };
type NumKey = Exclude<keyof Assumptions, "mode" | "niche" | "subNiche" | "targetKind" | "entryUnit" | "channels">;
const FIELDS: Array<{ key: NumKey; label: string; kind: "money" | "rate" | "int" | "days"; modes?: Mode[] }> = [
  { key: "agencyFee", label: "Honorários de marketing (R$/mês)", kind: "money" },
  { key: "cpl", label: "Custo por lead (R$)", kind: "money" },
  { key: "qualificationRate", label: "Taxa de qualificação (%)", kind: "rate" },
  { key: "schedulingRate", label: "Taxa de agendamento (%)", kind: "rate" },
  { key: "showRate", label: "Taxa de comparecimento (%)", kind: "rate" },
  { key: "closeRate", label: "Taxa de fechamento (%)", kind: "rate" },
  { key: "conversionRate", label: "Conversão global em venda (%) — usada sem as 4 etapas", kind: "rate" },
  { key: "currentRevenue", label: "Receita atual (R$/mês)", kind: "money" },
  { key: "contributionMargin", label: "Margem de contribuição (%)", kind: "rate" },
  { key: "extraCommercialCosts", label: "Custos comerciais adicionais (R$/mês)", kind: "money" },
  { key: "capacitySales", label: "Capacidade (novas vendas/mês)", kind: "int" },
  { key: "conversionDays", label: "Prazo médio de conversão (dias)", kind: "days" },
  { key: "realizedShare", label: "% da receita contratada realizada no horizonte (opcional)", kind: "rate" },
  { key: "receivedShare", label: "% da receita contratada recebida no horizonte (opcional)", kind: "rate" },
];

export interface SavedSim { id: string; name: string; leadId: string | null; scenarios: ScenarioSet; benchmarkIds: string[]; purpose: Purpose; companyName: string | null; recommendations: string | null; revision: number; archived: boolean; revisions: Array<{ revision: number; createdAt: string }> }

type Platform = "Meta" | "Google" | "BOTH";
// premissas que vêm de referências: são descartadas quando o nicho ou a plataforma mudam
const REFERENCE_KEYS = ["cpl", "qualificationRate", "schedulingRate", "showRate", "closeRate", "conversionRate", "avgTicket", "contributionMargin", "conversionDays", "channels", "entryUnit"] as const;
const strip = (a: Partial<Assumptions>) => Object.fromEntries(Object.entries(a).filter(([k, v]) => !(REFERENCE_KEYS as readonly string[]).includes(k) || (k === "avgTicket" && v !== null))) as Partial<Assumptions>;

function parse(raw: string, rate = false): number | null {
  const s = raw.replace(/r\$|%|\s/gi, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? (rate ? n / 100 : n) : null;
}

// mantém o texto digitado (vírgula, separadores) enquanto representar o mesmo valor
function NumberInput({ value, rate, onChange, className, placeholder }: { value: number | null | undefined; rate?: boolean; onChange: (v: number | null) => void; className: string; placeholder?: string }) {
  const [raw, setRaw] = useState("");
  const shown = value == null ? "" : String(rate ? Math.round(value * 1e6) / 1e4 : Math.round(value * 1e4) / 1e4).replace(".", ",");
  return <input inputMode="decimal" className={className} placeholder={placeholder ?? "não informado"} value={parse(raw, rate) === (value ?? null) && raw ? raw : shown} onBlur={() => setRaw("")} onChange={(e) => { setRaw(e.target.value); onChange(parse(e.target.value, rate)); }} />;
}

const field = "mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm";
const big = "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-base";

const CHANNEL_LABEL: Record<EntryUnit, string> = { CONVERSATION: "WhatsApp (conversas)", LEAD: "Formulário (leads)", VISIT: "Site (visitas → compras)", PURCHASE: "Compra direta" };

export function Calculator({ benchmarks, niches, leads, initial }: { benchmarks: Benchmark[]; niches: Niche[]; leads: Array<{ id: string; name: string }>; initial: SavedSim | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const saved = initial?.scenarios;
  const [nicheName, setNicheName] = useState(saved?.BASE.niche ?? "");
  const [query, setQuery] = useState(saved?.BASE.niche ?? "");
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<Platform>((saved?.BASE.channels?.length ?? 0) > 1 ? "BOTH" : "Meta");
  const [metaShare, setMetaShare] = useState(saved?.BASE.channels?.find((c) => c.platform === "Meta")?.share ?? 0.5);
  const [channel, setChannel] = useState<EntryUnit | "">(""); // "" = automático pelo nicho
  const [mode, setMode] = useState<Mode>(saved?.BASE.mode ?? "INVESTMENT");
  // o que a pessoa digitou (ou o que veio salvo) sempre prevalece sobre a referência
  const [typed, setTyped] = useState<Partial<Assumptions>>(saved?.BASE ?? {});
  const [edits, setEdits] = useState<Partial<Record<ScenarioKey, Partial<Assumptions>>>>(saved ? { CONSERVATIVE: saved.CONSERVATIVE, OPTIMISTIC: saved.OPTIMISTIC } : {});
  const [auto, setAuto] = useState(!saved);
  const [manual, setManual] = useState<string[]>([]);
  // respostas ao "informe só o que falta": o campo continua visível enquanto é preenchido
  const [channelCost, setChannelCost] = useState<Record<string, number | null>>({});
  const [asked, setAsked] = useState<{ cpl?: boolean; conversionRate?: boolean }>({});
  const [active, setActive] = useState<ScenarioKey>("BASE");
  const [name, setName] = useState(initial?.name ?? "");
  const [leadId, setLeadId] = useState<string | null>(initial?.leadId ?? null);
  const [purpose, setPurpose] = useState<Purpose>(initial?.purpose ?? "CLIENT_DEMAND");
  const [company, setCompany] = useState(initial?.companyName ?? "");
  const [recs, setRecs] = useState(initial?.recommendations ?? "");
  const [present, setPresent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const niche = niches.find((n) => normalize(n.name) === normalize(nicheName));
  const funnelModel = FUNNELS[niche?.funnel_model ?? "GENERIC"] ?? FUNNELS.GENERIC;
  const refs = useMemo(() => forNiche(benchmarks, nicheName ? [nicheName] : [], purpose), [benchmarks, nicheName, purpose]);

  const { base, picks } = useMemo(() => {
    let filled: Partial<Assumptions> = {};
    const found: Picked[] = [];
    if (auto && nicheName) {
      const first = pickFor(refs, platform === "Google" ? "Google" : "Meta", channel || funnelModel.entry, !!channel);
      found.push(first);
      filled = assumptionsFrom(first);
      if (platform === "BOTH") {
        const second = pickFor(refs, "Google", first.entry, !!channel);
        found.push(second);
        filled.channels = [{ platform: "Meta", share: metaShare, cpl: first.cost ? Number(first.cost.value) : null },
          { platform: "Google", share: 1 - metaShare, cpl: second.cost && second.entry === first.entry ? Number(second.cost.value) : null }];
      }
    }
    const result: Assumptions = { ...emptyAssumptions(mode), ...filled, ...typed, mode, niche: nicheName || null };
    // custo digitado nas premissas substitui o cálculo por canal
    if (typed.cpl !== undefined && typed.channels === undefined) result.channels = null;
    // custo informado para um canal sem referência não altera o outro canal
    if (result.channels) result.channels = result.channels.map((c) => (channelCost[c.platform] !== undefined ? { ...c, cpl: channelCost[c.platform] } : c));
    return { base: result, picks: found };
  }, [auto, nicheName, refs, platform, metaShare, channel, funnelModel.entry, mode, typed, channelCost]);

  const candidates = useMemo(() => [...picks.flatMap(pickedList), ...refs.filter((b) => manual.includes(b.id))], [picks, refs, manual]);
  // só entram no snapshot as referências cujo valor está de fato na premissa
  const used = useMemo(() => {
    if (!auto) return [...new Set([...(initial?.benchmarkIds ?? []), ...manual])];
    return [...new Set(candidates.filter((b) => {
      const f = METRICS[b.metric].field;
      if (!f) return false;
      const v = Number(b.value);
      return base[f] === v || (f === "cpl" && !!base.channels?.some((c) => c.cpl === v));
    }).map((b) => b.id))];
  }, [auto, candidates, base, manual, initial]);

  const set = useMemo<ScenarioSet>(() => {
    const derived = scenariosFrom(base, candidates);
    const merge = (k: ScenarioKey): Assumptions => ({ ...derived[k], ...edits[k], mode, niche: base.niche });
    return { CONSERVATIVE: merge("CONSERVATIVE"), BASE: base, OPTIMISTIC: merge("OPTIMISTIC") };
  }, [base, candidates, edits, mode]);

  const results = useMemo(() => computeScenarios(set), [set]);
  const diffs = useMemo(() => explainDifferences(set), [set]);
  const a = set[active];
  const r = results[active];
  const entry = ENTRY_LABEL[base.entryUnit ?? funnelModel.entry];
  // inclui o canal escolhido mesmo que a outra plataforma não o tenha
  const channels = [...new Set([...availableEntries(refs, platform === "Google" ? "Google" : "Meta"), ...(channel ? [channel] : [])])];

  function patch(p: Partial<Assumptions>) {
    if (active === "BASE") setTyped((t) => ({ ...t, ...p }));
    else setEdits((e) => ({ ...e, [active]: { ...e[active], ...p } }));
  }
  // campos da tela principal valem para os três cenários
  function patchAll(p: Partial<Assumptions>) {
    setTyped((t) => ({ ...t, ...p }));
    setEdits((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { ...v, ...p }])));
  }
  function refill() { setAuto(true); setTyped((t) => strip(t)); setEdits({}); setManual([]); setChannelCost({}); setAsked({}); }
  function chooseNiche(n: string) { setNicheName(n); setQuery(n); setOpen(false); setChannel(""); refill(); }
  function applyBenchmark(b: Benchmark) {
    const f = METRICS[b.metric].field;
    if (!f) return;
    patch({ [f]: Number(b.value), ...(f === "cpl" ? { channels: null } : {}) } as Partial<Assumptions>);
    setManual((u) => (u.includes(b.id) ? u : [...u, b.id]));
  }
  function save(asNew: boolean) {
    start(async () => {
      const res = await saveSimulationAction(asNew ? null : (initial?.id ?? null), { name, leadId, benchmarkIds: used, scenarios: set, purpose, companyName: company.trim() || null, recommendations: recs.trim() || null });
      setMsg(res.status === "success" ? "Simulação salva." : (res.message ?? "Erro ao salvar."));
      if (res.status === "success" && res.id && res.id !== initial?.id) router.push(`/growth?sim=${res.id}`);
    });
  }

  const source = (metricField: string, value: number | null | undefined) => {
    const b = candidates.find((c) => METRICS[c.metric].field === metricField && Number(c.value) === value);
    if (!b) return value == null ? null : auto ? "informado por você" : "premissa salva";
    return `${isHypothesis(b) ? `${PLANNING_LABEL.toLowerCase()} (estimativa)` : "referência"}: ${b.source} · confiança ${CONFIDENCE[b.confidence].toLowerCase()}${b.is_midpoint ? " · ponto médio da faixa (hipótese)" : ""}${b.is_approximation ? " · segmento relacionado" : ""}${isStale(b) ? " · VENCIDA" : ""}`;
  };
  // com dois canais, pede o custo de cada canal sem referência
  const byChannel = base.channels && base.channels.length > 1 ? base.channels : null;
  const askChannels = nicheName && byChannel ? byChannel.filter((c) => c.share > 0 && (c.cpl == null || channelCost[c.platform] !== undefined)) : [];
  const askCost = !!nicheName && !byChannel && (base.cpl == null || !!asked.cpl);
  const hasStages = [base.qualificationRate, base.schedulingRate, base.showRate, base.closeRate].every((v) => v != null);
  const conversion = hasStages ? base.qualificationRate! * base.schedulingRate! * base.showRate! * base.closeRate! : (base.conversionRate ?? null);
  const askConversion = !!nicheName && !hasStages && (conversion == null || !!asked.conversionRate);
  const suggestions = searchNiches(niches, query === nicheName ? "" : query, 12);
  const rate = (v: number | null) => (v == null ? "indisponível" : `${num(v * 100, 2)}%`);

  const cards = [
    [mode === "TARGET" ? "Investimento necessário" : `${entry.plural} estimados`, mode === "TARGET" ? brl(r.mediaInvestment) : num(r.leads, 0)],
    [mode === "TARGET" ? "Vendas necessárias" : "Vendas esperadas", num(mode === "TARGET" ? r.salesWholeNeeded : r.sales, mode === "TARGET" ? 0 : 1)],
    ["Faturamento incremental", brl(r.contractedRevenue)],
    [mode === "TARGET" ? `${entry.plural} necessários` : "CAC de mídia", mode === "TARGET" ? num(r.leads, 0) : brl(r.cacMedia)],
    ["ROAS (receita ÷ mídia)", r.roas == null ? "indisponível" : `${num(r.roas, 1)}x`],
    ["ROI (margem − custos)", r.roi == null ? "faltam margem e custos" : `${num(r.roi * 100, 0)}%`],
  ] as const;
  const funnel = [[entry.plural, r.leads], ["Qualificados", r.qualified], ["Agendamentos", r.scheduled], ["Comparecimentos", r.attended], ["Vendas (esperadas)", r.sales]] as const;
  const max = Math.max(1, ...funnel.map(([, v]) => v ?? 0));

  return (
    <div className="space-y-5">
      {!present && (
        <section className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative text-xs">
            <label>Nicho
              <input value={query} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} placeholder="Buscar nicho…" className={big} role="combobox" aria-expanded={open} aria-controls="niche-list" />
            </label>
            {open && suggestions.length > 0 && (
              <ul id="niche-list" role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-surface text-sm shadow-lg">
                {suggestions.map((n) => { const covered = benchmarks.some((b) => normalize(b.niche) === normalize(n.name)); return (
                  <li key={n.id} role="option" aria-selected={n.name === nicheName}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseNiche(n.name)} className="flex w-full justify-between gap-2 px-2 py-1.5 text-left hover:bg-surface-muted">
                    <span>{n.name}<span className="block text-xs text-foreground-secondary">{n.category}</span></span>{covered && <span className="text-xs text-accent">com referência</span>}</button></li>); })}
              </ul>
            )}
          </div>
          <label className="text-xs">Plataforma
            <select value={platform} onChange={(e) => { setPlatform(e.target.value as Platform); refill(); }} className={big}><option value="Meta">Meta Ads</option><option value="Google">Google Ads</option><option value="BOTH">Meta + Google</option></select>
          </label>
          {channels.length > 1 && (
            <label className="text-xs">Canal de conversão
              <select value={channel} onChange={(e) => { setChannel(e.target.value as EntryUnit | ""); refill(); }} className={big}>
                <option value="">Automático pelo nicho</option>
                {channels.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
              </select>
            </label>
          )}
          {mode === "INVESTMENT"
            ? <label className="text-xs">Investimento mensal (R$)<NumberInput className={big} value={base.mediaInvestment} onChange={(v) => patchAll({ mediaInvestment: v })} /></label>
            : <label className="text-xs">Meta de faturamento mensal (R$)<NumberInput className={big} value={base.targetRevenue} onChange={(v) => patchAll({ targetRevenue: v })} /></label>}
          <label className="text-xs">Ticket médio real (R$)<NumberInput className={big} value={base.avgTicket} onChange={(v) => patchAll({ avgTicket: v })} /></label>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="inline-flex overflow-hidden rounded-md border border-border">
          {(["INVESTMENT", "TARGET"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`px-3 py-1 ${mode === m ? "bg-accent text-white" : ""}`}>{m === "INVESTMENT" ? "Investimento → resultado" : "Meta → investimento"}</button>)}
        </div>
        <button onClick={() => setPresent((p) => !p)} className="rounded-md border border-border px-3 py-1">{present ? "Editar" : "Modo apresentação"}</button>
        {platform === "BOTH" && !present && <label className="flex items-center gap-2 text-xs">Meta {Math.round(metaShare * 100)}% · Google {Math.round((1 - metaShare) * 100)}%<input type="range" min={0} max={100} step={5} value={Math.round(metaShare * 100)} onChange={(e) => { setMetaShare(Number(e.target.value) / 100); setAuto(true); setTyped((t) => ({ ...t, channels: undefined })); }} /></label>}
        {mode === "TARGET" && !present && <>
          <span className="text-xs text-foreground-secondary">A meta é o faturamento que o investimento deve gerar (não inclui o faturamento atual).</span>
          {base.targetKind === "TOTAL" && <label className="flex items-center gap-1 text-xs">Faturamento atual (simulação antiga: meta total)<NumberInput className="w-32 rounded-md border border-border bg-surface px-2 py-1 text-sm" value={base.currentRevenue} onChange={(v) => patchAll({ currentRevenue: v })} /></label>}
        </>}
      </div>

      {!nicheName && !present && <p className="rounded-md border border-border px-3 py-2 text-sm text-foreground-secondary">Escolha o nicho para carregar as referências. Sem referência, a calculadora pede somente o que faltar.</p>}
      {!present && (askChannels.length > 0 || askCost || askConversion) && (
        <section className="grid gap-3 rounded-md border border-accent p-3 md:grid-cols-2">
          <p className="text-sm font-medium md:col-span-2">Não há referência validada para tudo neste nicho. Informe só o que falta (hipótese sua):</p>
          {askChannels.map((c) => <label key={c.platform} className="text-xs">{entry.cost} no {c.platform} (R$)<NumberInput className={field} value={c.cpl} onChange={(v) => setChannelCost((m) => ({ ...m, [c.platform]: v }))} /></label>)}
          {askCost && <label className="text-xs">{entry.cost} (R$)<NumberInput className={field} value={base.cpl} onChange={(v) => { setAsked((x) => ({ ...x, cpl: true })); patchAll({ cpl: v }); }} /></label>}
          {askConversion && <label className="text-xs">De cada 100 {entry.plural.toLowerCase()}, quantos compram? (%)<NumberInput className={field} rate value={base.conversionRate} onChange={(v) => { setAsked((x) => ({ ...x, conversionRate: true })); patchAll({ conversionRate: v }); }} /></label>}
        </section>
      )}
      {nicheName && (
        <p className="text-xs text-foreground-secondary">{funnelModel.steps}. {entry.cost}: <b>{r.channels?.length ? r.channels.map((c) => c.platform).join(" + ") : brl(base.cpl)}</b>{!r.channels?.length && source("cpl", base.cpl) ? ` (${source("cpl", base.cpl)})` : ""} · conversão em venda: <b>{rate(conversion)}</b>{!hasStages && source("conversionRate", base.conversionRate) ? ` (${source("conversionRate", base.conversionRate)})` : ""}</p>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([k, v]) => <div key={k} className="rounded-lg border border-border p-3"><dt className="text-xs text-foreground-secondary">{k}</dt><dd className={v.includes("indisponível") || v.includes("faltam") ? "text-sm text-foreground-muted" : "text-2xl font-semibold"}>{v}</dd></div>)}
      </dl>
      {r.channels && r.channels.length > 0 && <p className="text-xs">{r.channels.map((c) => `${c.platform}: ${brl(c.media)} → ${num(c.leads, 0)} ${entry.plural.toLowerCase()}`).join(" · ")}</p>}

      <details className="rounded-md border border-border p-3 text-sm">
        <summary className="cursor-pointer font-medium">Memória de cálculo</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-foreground-secondary">
          {mode === "TARGET" ? (<>
            <li>Vendas necessárias = meta {brl(base.targetRevenue)} ÷ ticket médio {brl(base.avgTicket)} = {num(r.sales, 2)}</li>
            <li>{entry.plural} necessários = vendas ÷ conversão acumulada ({conversion == null ? "indisponível" : `${num(conversion * 100, 2)}%`}) = {num(r.leads, 1)}</li>
            <li>Investimento necessário = {entry.plural.toLowerCase()} × {entry.cost.toLowerCase()} {brl(base.cpl)} = {brl(r.mediaInvestment)}</li>
          </>) : (<>
            <li>{entry.plural} = investimento {brl(base.mediaInvestment)} ÷ {entry.cost.toLowerCase()} {brl(base.cpl)} = {num(r.leads, 1)}</li>
            <li>Conversão acumulada = {hasStages ? [base.qualificationRate, base.schedulingRate, base.showRate, base.closeRate].map(rate).join(" × ") : "taxa global informada"} = {conversion == null ? "indisponível" : `${num(conversion * 100, 2)}%`}</li>
            <li>Vendas esperadas = {entry.plural.toLowerCase()} × conversão = {num(r.sales, 2)} (expectativa estatística, não garantia)</li>
            <li>Faturamento = vendas × ticket {brl(base.avgTicket)} = {brl(r.contractedRevenue)}</li>
            <li>ROAS = faturamento ÷ investimento = {r.roas == null ? "indisponível" : `${num(r.roas, 2)}x`} · CAC de mídia = investimento ÷ vendas = {brl(r.cacMedia)}</li>
          </>)}
        </ol>
        <p className="mt-2 text-xs text-foreground-secondary">Taxas e custos são referências editáveis; alterar aqui não muda a biblioteca de referências.</p>
      </details>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Cenários</h2>
        <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Indicador</th>{SCENARIO_KEYS.map((k) => <th key={k}>{LABEL[k]}</th>)}</tr></thead>
          <tbody>{([[entry.plural, (x: typeof r) => num(x.leads, 0)], ["Vendas esperadas", (x: typeof r) => num(x.sales, 1)], ["Faturamento", (x: typeof r) => brl(x.contractedRevenue)], ["Investimento", (x: typeof r) => brl(x.mediaInvestment)], ["CAC de mídia", (x: typeof r) => brl(x.cacMedia)], ["Resultado após custos", (x: typeof r) => brl(x.netResult)]] as const).map(([label, f]) => (
            <tr key={label} className="border-b border-border"><td className="py-1">{label}</td>{SCENARIO_KEYS.map((k) => <td key={k}>{f(results[k])}</td>)}</tr>))}</tbody></table>
        <p className="mt-1 text-xs text-foreground-secondary">Conservador e otimista usam a faixa da referência quando existe; sem faixa, ±20% no custo e na conversão. Você pode editar cada cenário nas premissas avançadas. Projeção, não resultado garantido.{diffs.length === 0 ? " Os três cenários têm as mesmas premissas." : ""}</p>
      </section>

      {r.warnings.filter((w) => w.code !== "CONVERSION_NOT_MODELED" && w.code !== "MISSING_INPUT").map((w, i) => <p key={i} className={`rounded-md border px-3 py-1.5 text-sm ${w.code === "OVER_CAPACITY" || w.code === "LOSS" ? "border-danger text-danger" : "border-border text-foreground-secondary"}`}>{w.message}</p>)}

      {!present && (
        <details className="rounded-md border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Premissas avançadas e referências</summary>
          <div className="mt-3 flex gap-1 border-b border-border">
            {SCENARIO_KEYS.map((k) => <button key={k} onClick={() => setActive(k)} className={`px-3 py-1.5 text-sm ${active === k ? "border-b-2 border-accent font-medium" : "text-foreground-secondary"}`}>{LABEL[k]}</button>)}
            {active !== "BASE" && edits[active] && <button onClick={() => setEdits((e) => ({ ...e, [active]: undefined }))} className="ml-auto text-xs underline">Voltar ao automático</button>}
          </div>
          <div className="mt-3 grid gap-4 lg:grid-cols-[2fr_1fr]">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="text-xs">Subnicho<input value={a.subNiche ?? ""} onChange={(e) => patch({ subNiche: e.target.value || null })} className={field} /></label>
              <label className="text-xs">Finalidade<select value={purpose} onChange={(e) => setPurpose(e.target.value as Purpose)} className={field}>{(Object.keys(PURPOSE_LABEL) as Purpose[]).map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}</select></label>
              {FIELDS.map((f) => (
                <label key={f.key} className="text-xs">{f.key === "cpl" ? `${entry.cost} (R$)` : f.label}
                  <NumberInput className={field} rate={f.kind === "rate"} value={a[f.key]} onChange={(v) => patch({ [f.key]: v, ...(f.key === "cpl" ? { channels: null } : {}) })} />
                </label>
              ))}
            </div>
            <aside className="space-y-2 text-xs">
              <p className="font-medium">Referências do nicho</p>
              {refs.length === 0 && <p className="text-foreground-secondary">Nenhuma referência cadastrada para este nicho.</p>}
              {refs.map((b) => { const compat = checkCompatibility(purpose, b); return (
                <div key={b.id} className="rounded-md border border-border p-2">
                  <p>{METRICS[b.metric].label}: <b>{METRICS[b.metric].kind === "rate" ? rate(Number(b.value)) : num(Number(b.value), 2)}</b>{b.platform ? ` · ${b.platform}` : ""}{b.is_demo && <span className="ml-1 rounded bg-warning/20 px-1">FICTÍCIO</span>}{isStale(b) && <span className="ml-1 rounded bg-warning/20 px-1">VENCIDA</span>}{isHypothesis(b) && <span className="ml-1 rounded bg-warning/20 px-1">ESTIMATIVA</span>}</p>
                  {b.suggested_target && <p className="text-foreground-secondary">Meta operacional sugerida (não aplicada): {brl(Number(b.suggested_target))}</p>}
                  <p className="text-foreground-secondary">{ORIGIN_LABEL[b.origin_class]} · {b.source} · {b.reference_date} · confiança {CONFIDENCE[b.confidence].toLowerCase()}{b.sample_size ? ` · amostra ${b.sample_size}` : ""}</p>
                  <p className="text-foreground-secondary">{b.metric_definition}</p>
                  {compat.ok && METRICS[b.metric].field && <button onClick={() => applyBenchmark(b)} className="mt-1 underline">Usar no cenário {LABEL[active]}</button>}
                </div>); })}
            </aside>
          </div>
        </details>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Funil projetado — {LABEL[active]}</h2>
        {funnel.filter(([, v], i) => i === 0 || i === 4 || v !== null).map(([label, v]) => (
          <div key={label} className="text-sm"><div className="flex justify-between"><span>{label}</span><span>{num(v, 1)}</span></div>
            <div className="h-2 rounded bg-surface-muted"><div className="h-2 rounded bg-accent" style={{ width: `${v === null ? 0 : (v / max) * 100}%` }} /></div></div>
        ))}
        {r.levers.length > 0 && <ul className="text-xs text-foreground-secondary">{r.levers.slice(0, 3).map((l) => <li key={l.key}>{l.label} {l.change}: {l.metric === "mediaInvestment" ? "reduz a mídia necessária em" : "melhora o resultado em"} <b>{brl(l.benefit)}</b>/mês</li>)}</ul>}
      </section>

      {!present && (
        <section className="space-y-2 rounded-md border border-border p-3">
          <h2 className="text-sm font-semibold">Salvar simulação</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da simulação" className="min-w-56 rounded-md border border-border bg-surface px-2 py-1" />
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Empresa (prospect)" className="rounded-md border border-border bg-surface px-2 py-1" />
            <select value={leadId ?? ""} onChange={(e) => setLeadId(e.target.value || null)} className="rounded-md border border-border bg-surface px-2 py-1"><option value="">Sem lead vinculado</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
            <button disabled={pending || !name.trim() || initial?.archived} onClick={() => save(false)} className="rounded-md border border-border px-3 py-1 disabled:opacity-50">{initial ? "Salvar nova revisão" : "Salvar"}</button>
            {initial && <a href={`/api/growth/${initial.id}/pdf`} target="_blank" rel="noreferrer" className="rounded-md border border-border px-3 py-1">PDF (última revisão salva)</a>}
            {initial && <button disabled={pending || !name.trim()} onClick={() => save(true)} className="rounded-md border border-border px-3 py-1 disabled:opacity-50">Salvar como nova</button>}
            {initial && <button disabled={pending} onClick={() => start(async () => { const res = await duplicateSimulationAction(initial.id); if (res.id) router.push(`/growth?sim=${res.id}`); else setMsg(res.message ?? "Erro"); })} className="rounded-md border border-border px-3 py-1">Duplicar</button>}
            {msg && <span className="text-xs text-foreground-secondary">{msg}</span>}
          </div>
          <label className="block text-xs">Recomendações do responsável comercial (aparecem no relatório; uma por linha)<textarea value={recs} onChange={(e) => setRecs(e.target.value)} rows={3} maxLength={4000} className={field} /></label>
        </section>
      )}
    </div>
  );
}
