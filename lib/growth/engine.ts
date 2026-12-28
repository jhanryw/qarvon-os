// Motor determinístico da Growth Calculator. Puro: sem IA, sem I/O, sem React.
// Premissa ausente => resultado dependente "null" (indisponível); nunca inventamos valores.
// Projeção é expectativa matemática, não resultado garantido.
export const ENGINE_VERSION = "growth-1.3.0";

export type Mode = "INVESTMENT" | "TARGET";
export type TargetKind = "INCREMENTAL" | "TOTAL";

export interface Assumptions {
  mode: Mode;
  niche?: string | null;
  subNiche?: string | null;
  mediaInvestment: number | null; // R$/mês (modo INVESTMENT)
  agencyFee: number | null; // honorários de marketing R$/mês
  cpl: number | null; // custo por lead (R$)
  qualificationRate: number | null; // 0..1 (lead → qualificado)
  schedulingRate: number | null; // qualificado → agendado
  showRate: number | null; // agendado → comparecido
  closeRate: number | null; // comparecido → venda
  avgTicket: number | null; // valor CONTRATADO por venda (R$)
  currentRevenue: number | null; // receita mensal atual
  targetRevenue: number | null; // meta (modo TARGET)
  targetKind: TargetKind;
  contributionMargin: number | null; // 0..1
  extraCommercialCosts: number | null; // R$/mês
  capacitySales: number | null; // máximo de novas vendas atendíveis por mês
  conversionDays: number | null; // prazo médio lead → venda
  realizedShare: number | null; // 0..1 da receita contratada reconhecida no horizonte (opcional)
  receivedShare: number | null; // 0..1 da receita contratada efetivamente recebida no horizonte (opcional)
  // taxa global entrada → venda: usada somente quando as quatro etapas não estão completas
  conversionRate?: number | null;
  // o que "cpl" custa: lead, conversa iniciada, visita ou compra (rótulo; não altera a conta)
  entryUnit?: EntryUnit | null;
  // divisão da verba entre plataformas; com 2+ canais o custo por entrada é derivado de cada um
  channels?: Channel[] | null;
}
export type EntryUnit = "LEAD" | "CONVERSATION" | "VISIT" | "PURCHASE";
export interface Channel { platform: string; share: number; cpl: number | null }

// custo efetivo = 1 / Σ(participação ÷ custo): equivale a calcular cada canal com a sua verba e somar as entradas.
export function blendedCpl(channels: Channel[]): number | null {
  const used = channels.filter((c) => c.share > 0);
  const total = used.reduce((s, c) => s + c.share, 0);
  if (!used.length || used.some((c) => !c.cpl || c.cpl <= 0)) return null;
  return total / used.reduce((s, c) => s + c.share / (c.cpl as number), 0);
}

export type WarningCode =
  | "CONVERSION_NOT_MODELED" | "MISSING_INPUT" | "ZERO_RATE" | "TARGET_ALREADY_MET" | "OVER_CAPACITY" | "LOSS" | "CONVERSION_LAG" | "INVALID";
export interface Warning { code: WarningCode; message: string }

export interface Results {
  version: string;
  // funil (expectativa matemática; fracionário)
  leads: number | null;
  qualified: number | null;
  scheduled: number | null;
  attended: number | null;
  sales: number | null;
  salesWholeFloor: number | null; // vendas inteiras prováveis
  salesWholeNeeded: number | null; // modo TARGET: vendas inteiras necessárias
  // dinheiro — três conceitos distintos
  contractedRevenue: number | null;
  channels?: Array<{ platform: string; media: number | null; leads: number | null }>;
  roi?: number | null; // (margem − custo de aquisição) ÷ custo de aquisição
  realizedRevenue: number | null; // null sem premissa realizedShare
  receivedCash: number | null; // null sem premissa receivedShare
  // custos e retorno
  mediaInvestment: number | null; // informado ou necessário
  acquisitionCost: number | null; // mídia + honorários + custos comerciais
  cacMedia: number | null;
  cacFull: number | null;
  roas: number | null; // contratado / mídia
  contributionMargin: number | null; // margem incremental (contratado × margem)
  netResult: number | null; // margem − custo de aquisição
  breakEvenSales: number | null; // vendas esperadas p/ cobrir o custo de aquisição
  breakEvenSalesWhole: number | null;
  maxSustainableCpl: number | null; // CPL em que o resultado após custos é zero (mídia fixa)
  projectedTotalRevenue: number | null; // receita atual + contratado incremental
  // capacidade
  capacitySales: number | null;
  overCapacity: boolean | null;
  maxRevenueWithinCapacity: number | null;
  // limitado à capacidade: min(vendas projetadas, capacidade). Sem capacidade informada = projeção.
  servedSales: number | null;
  servedRevenue: number | null;
  servedNetResult: number | null;
  bottlenecks: Array<{ stage: string; rate: number }>; // menor taxa nominal primeiro (apenas referência)
  levers: Lever[]; // alavancas ordenadas pelo impacto de uma alteração padronizada
  conversionModeled: false; // o prazo de conversão NÃO desloca valores no tempo (regime mensal estável)
  conversionDays: number | null;
  warnings: Warning[];
}

export interface Lever {
  key: string; label: string; change: string;
  metric: "netResult" | "contractedRevenue" | "mediaInvestment"; // o que foi comparado
  baseline: number; changed: number; benefit: number; // benefit > 0 = melhora (em R$)
}

const STAGES = [
  ["Qualificação", "qualificationRate"],
  ["Agendamento", "schedulingRate"],
  ["Comparecimento", "showRate"],
  ["Fechamento", "closeRate"],
] as const;

const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const mul = (...v: Array<number | null>): number | null => (v.every(ok) ? (v as number[]).reduce((a, b) => a * b, 1) : null);
const div = (a: number | null, b: number | null): number | null => (ok(a) && ok(b) && b > 0 ? a / b : null);
const r2 = (n: number | null): number | null => (n === null ? null : Math.round(n * 100) / 100);
const r4 = (n: number | null): number | null => (n === null ? null : Math.round(n * 10000) / 10000);

export function emptyAssumptions(mode: Mode = "INVESTMENT"): Assumptions {
  return {
    mode, niche: null, subNiche: null, mediaInvestment: null, agencyFee: null, cpl: null, qualificationRate: null, schedulingRate: null,
    showRate: null, closeRate: null, avgTicket: null, currentRevenue: null, targetRevenue: null, targetKind: "INCREMENTAL",
    contributionMargin: null, extraCommercialCosts: null, capacitySales: null, conversionDays: null, realizedShare: null, receivedShare: null,
  };
}

export function computeProjection(input: Assumptions, depth = 0): Results {
  const multi = (input.channels?.filter((c) => c.share > 0).length ?? 0) > 1;
  const a = multi ? { ...input, cpl: blendedCpl(input.channels!) } : input;
  const warnings: Warning[] = [];
  const warn = (code: WarningCode, message: string) => warnings.push({ code, message });

  // taxa de conversão do lead até a venda
  const staged = mul(a.qualificationRate, a.schedulingRate, a.showRate, a.closeRate);
  const k = staged ?? a.conversionRate ?? null;
  const zeroRate: string[] = STAGES.filter(([, key]) => a[key] === 0).map(([label]) => label);
  if (staged === null && a.conversionRate === 0) zeroRate.push("Conversão global");
  if (zeroRate.length) warn("ZERO_RATE", `Taxa zero em: ${zeroRate.join(", ")}. Nenhuma venda é esperada.`);
  const missing = STAGES.filter(([, key]) => !ok(a[key])).map(([label]) => label);
  if (missing.length && k === null) warn("MISSING_INPUT", `Taxas ausentes: ${missing.join(", ")}.`);

  let media = a.mode === "INVESTMENT" ? a.mediaInvestment : null;
  let salesWholeNeeded: number | null = null;

  if (a.mode === "TARGET") {
    let needed: number | null = null; // receita incremental a gerar
    if (!ok(a.targetRevenue)) warn("MISSING_INPUT", "Meta de receita ausente.");
    else if (a.targetKind === "INCREMENTAL") needed = a.targetRevenue;
    else if (!ok(a.currentRevenue)) warn("MISSING_INPUT", "Meta total exige a receita atual.");
    else needed = a.targetRevenue - a.currentRevenue;
    if (needed !== null && needed <= 0) {
      warn("TARGET_ALREADY_MET", "A receita atual já atinge a meta: nenhum investimento adicional é necessário.");
      needed = 0;
    }
    const salesNeeded = needed === null ? null : needed === 0 ? 0 : div(needed, a.avgTicket);
    if (needed !== null && needed > 0 && !ok(a.avgTicket)) warn("MISSING_INPUT", "Ticket médio ausente.");
    salesWholeNeeded = salesNeeded === null ? null : Math.ceil(salesNeeded - 1e-9);
    if (salesNeeded === 0) media = 0;
    else if (salesNeeded !== null && k !== null && k > 0 && ok(a.cpl) && a.cpl > 0) media = (salesNeeded / k) * a.cpl;
    else if (salesNeeded !== null && k === 0) warn("INVALID", "Meta inalcançável com taxa zero no funil.");
  }

  const leads = div(media, a.cpl);
  const qualified = mul(leads, a.qualificationRate);
  const scheduled = mul(qualified, a.schedulingRate);
  const attended = mul(scheduled, a.showRate);
  const sales = mul(leads, k);
  const contracted = mul(sales, a.avgTicket);
  if (media !== null && !ok(a.cpl)) warn("MISSING_INPUT", "CPL ausente.");
  if (a.mode === "INVESTMENT" && !ok(a.mediaInvestment)) warn("MISSING_INPUT", "Investimento em mídia ausente.");

  const fixed = (ok(a.agencyFee) ? a.agencyFee : 0) + (ok(a.extraCommercialCosts) ? a.extraCommercialCosts : 0);
  const fixedKnown = ok(a.agencyFee) && ok(a.extraCommercialCosts);
  const acquisition = media === null ? null : media + fixed;
  const fullKnown = acquisition !== null && fixedKnown;
  if (acquisition !== null && !fixedKnown) warn("MISSING_INPUT", "Honorários ou custos comerciais não informados: CAC completo indisponível.");

  const margin = mul(contracted, a.contributionMargin);
  const net = margin !== null && fullKnown ? margin - (acquisition as number) : null;
  if (net !== null && net < 0) warn("LOSS", "Resultado incremental negativo após os custos de aquisição.");

  const unitMargin = mul(a.avgTicket, a.contributionMargin);
  const breakEven = fullKnown ? div(acquisition, unitMargin) : null;

  // CPL em que o resultado é zero com mídia fixa: media·k·T·m / (media + fixos)
  let maxCpl: number | null = null;
  if (a.mode === "INVESTMENT" ? ok(media) : media !== null && media > 0) {
    const num = mul(media, k, unitMargin);
    maxCpl = fixedKnown && num !== null && (media as number) + fixed > 0 ? num / ((media as number) + fixed) : null;
  }

  // capacidade
  const cap = ok(a.capacitySales) ? a.capacitySales : null;
  const required = a.mode === "TARGET" ? div(salesWholeNeeded, 1) : sales;
  const over = cap === null || required === null ? null : required > cap + 1e-9;
  if (over) warn("OVER_CAPACITY", `A projeção exige ${r2(required)} venda(s)/mês e a capacidade informada é ${cap}.`);
  if (ok(a.conversionDays) && a.conversionDays > 30) warn("CONVERSION_LAG", `Prazo médio de ${a.conversionDays} dias: o efeito completo só ocorre após ~${Math.ceil(a.conversionDays / 30)} mês(es); os primeiros meses tendem a ficar abaixo da projeção.`);

  warn("CONVERSION_NOT_MODELED", ok(a.conversionDays)
    ? `Prazo de conversão de ${a.conversionDays} dias informado, mas NÃO incorporado ao cálculo: os valores representam um regime mensal estável, sem defasagem entre investimento, venda, competência e recebimento.`
    : "O prazo de conversão não é incorporado ao cálculo: os valores representam um regime mensal estável.");
  const served = sales === null ? null : cap === null ? sales : Math.min(sales, cap);
  const servedRevenue = mul(served, a.avgTicket);
  const servedMargin = mul(servedRevenue, a.contributionMargin);
  const bottlenecks = STAGES.filter(([, key]) => ok(a[key])).map(([stage, key]) => ({ stage, rate: a[key] as number })).sort((x, y) => x.rate - y.rate);

  return {
    version: ENGINE_VERSION,
    leads: r2(leads), qualified: r2(qualified), scheduled: r2(scheduled), attended: r2(attended), sales: r4(sales),
    salesWholeFloor: sales === null ? null : Math.floor(sales + 1e-9),
    salesWholeNeeded,
    contractedRevenue: r2(contracted),
    realizedRevenue: r2(mul(contracted, a.realizedShare)),
    receivedCash: r2(mul(contracted, a.receivedShare)),
    mediaInvestment: r2(media), acquisitionCost: r2(fullKnown ? acquisition : null),
    cacMedia: r2(sales !== null && sales > 0 ? div(media, sales) : null),
    cacFull: r2(fullKnown && sales !== null && sales > 0 ? div(acquisition, sales) : null),
    roas: r4(media !== null && media > 0 ? div(contracted, media) : null),
    contributionMargin: r2(margin), netResult: r2(net),
    roi: r4(net === null ? null : div(net, acquisition)),
    channels: multi ? input.channels!.filter((c) => c.share > 0).map((c) => {
      const m = media === null ? null : media * (c.share / input.channels!.reduce((s, x) => s + x.share, 0));
      return { platform: c.platform, media: r2(m), leads: r2(div(m, c.cpl)) };
    }) : [],
    breakEvenSales: r4(breakEven), breakEvenSalesWhole: breakEven === null ? null : Math.ceil(breakEven - 1e-9),
    maxSustainableCpl: r2(maxCpl),
    projectedTotalRevenue: contracted !== null && ok(a.currentRevenue) ? r2(a.currentRevenue + contracted) : null,
    capacitySales: cap, overCapacity: over,
    maxRevenueWithinCapacity: cap !== null && ok(a.avgTicket) ? r2(cap * a.avgTicket) : null,
    servedSales: r4(served), servedRevenue: r2(servedRevenue),
    servedNetResult: r2(servedMargin !== null && fullKnown ? servedMargin - (acquisition as number) : null),
    bottlenecks, levers: depth === 0 ? computeLevers(input, { netResult: net, contractedRevenue: contracted, mediaInvestment: media }) : [], conversionModeled: false, conversionDays: ok(a.conversionDays) ? a.conversionDays : null, warnings,
  };
}

// Impacto de alterações PADRONIZADAS e declaradas (não são previsões): +5 p.p. em cada taxa (limitado a 100%),
// CPL −10% e ticket +10%. Compara o resultado recalculado pelo próprio motor.
const PP = 0.05;
function computeLevers(a: Assumptions, base: { netResult: number | null; contractedRevenue: number | null; mediaInvestment: number | null }): Lever[] {
  const metric = a.mode === "TARGET" ? "mediaInvestment" : base.netResult !== null ? "netResult" : "contractedRevenue";
  const pick = (r: Results) => (metric === "mediaInvestment" ? r.mediaInvestment : metric === "netResult" ? r.netResult : r.contractedRevenue);
  const baseline = base[metric];
  if (baseline === null) return [];
  const staged = STAGES.every(([, key]) => ok(a[key]));
  const tries: Array<{ key: string; label: string; change: string; next: Assumptions | null }> = [
    { key: "conversionRate", label: "Conversão em venda", change: "+10%", next: !staged && ok(a.conversionRate) && a.conversionRate < 1 ? { ...a, conversionRate: Math.min(1, a.conversionRate * 1.1) } : null },
    ...STAGES.map(([label, key]) => ({ key, label: `${label}`, change: "+5 p.p.", next: ok(a[key]) && a[key] < 1 ? { ...a, [key]: Math.min(1, a[key] + PP) } : null })),
    { key: "cpl", label: "Custo por lead", change: "−10%", next: a.channels && a.channels.length > 1 ? { ...a, channels: a.channels.map((c) => ({ ...c, cpl: c.cpl === null ? null : c.cpl * 0.9 })) } : ok(a.cpl) ? { ...a, cpl: a.cpl * 0.9 } : null },
    { key: "avgTicket", label: "Ticket médio", change: "+10%", next: ok(a.avgTicket) ? { ...a, avgTicket: a.avgTicket * 1.1 } : null },
  ];
  const out: Lever[] = [];
  for (const t of tries) {
    if (!t.next) continue;
    const changed = pick(computeProjection(t.next, 1));
    if (changed === null) continue;
    const benefit = metric === "mediaInvestment" ? baseline - changed : changed - baseline; // no modo meta, menos mídia é melhor
    out.push({ key: t.key, label: t.label, change: t.change, metric, baseline, changed, benefit: Math.round(benefit * 100) / 100 });
  }
  return out.sort((x, y) => y.benefit - x.benefit);
}

// ---- cenários: três conjuntos de premissas EDITÁVEIS. Não há multiplicadores ocultos.
export const SCENARIO_KEYS = ["CONSERVATIVE", "BASE", "OPTIMISTIC"] as const;
export type ScenarioKey = (typeof SCENARIO_KEYS)[number];
export type ScenarioSet = Record<ScenarioKey, Assumptions>;

export function computeScenarios(set: ScenarioSet): Record<ScenarioKey, Results> {
  return { CONSERVATIVE: computeProjection(set.CONSERVATIVE), BASE: computeProjection(set.BASE), OPTIMISTIC: computeProjection(set.OPTIMISTIC) };
}

const NUMERIC_KEYS = [
  "mediaInvestment", "agencyFee", "cpl", "qualificationRate", "schedulingRate", "showRate", "closeRate", "avgTicket", "currentRevenue",
  "targetRevenue", "contributionMargin", "conversionRate", "extraCommercialCosts", "capacitySales", "conversionDays", "realizedShare", "receivedShare",
] as const;

// Lista exatamente as premissas que diferem entre os cenários.
export function explainDifferences(set: ScenarioSet): Array<{ key: string; values: Record<ScenarioKey, number | string | null> }> {
  const out: Array<{ key: string; values: Record<ScenarioKey, number | string | null> }> = [];
  for (const key of [...NUMERIC_KEYS, "mode", "targetKind"] as const) {
    const values = { CONSERVATIVE: set.CONSERVATIVE[key] ?? null, BASE: set.BASE[key] ?? null, OPTIMISTIC: set.OPTIMISTIC[key] ?? null } as Record<ScenarioKey, number | string | null>;
    if (new Set(Object.values(values)).size > 1) out.push({ key, values });
  }
  return out;
}
