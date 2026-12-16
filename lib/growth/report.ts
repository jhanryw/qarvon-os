import { SCENARIO_KEYS, blendedCpl, explainDifferences, type Results, type ScenarioKey, type ScenarioSet } from "@/lib/growth/engine";
import { isHypothesis, METRICS, PLANNING_LABEL, SOURCE_KINDS, type Benchmark } from "@/lib/growth/benchmarks";
import { CAVEATS } from "@/lib/growth/report-caveats";
import { brl, num, pct, UNAVAILABLE } from "@/lib/growth/format";
import { ORIGIN_LABEL } from "@/lib/growth/compat";

// Modelo do relatório entregue ao prospect. Puro e testável. Construído SOMENTE a partir da revisão salva
// (o que foi apresentado), nunca recalculado com premissas novas. Não inclui custos internos da Qarvon:
// benchmarks de aquisição B2B da própria Qarvon são omitidos e dados do OS aparecem só de forma agregada.
export interface ReportInput {
  name: string; companyName: string | null; createdAt: string; revision: number; engineVersion: string;
  purpose: string; recommendations: string | null; recommendationsTitle?: string; scenarios: ScenarioSet; results: Record<ScenarioKey, Results>; benchmarks: Benchmark[];
}
export interface ReportModel {
  title: string; company: string; date: string; revision: number; engineVersion: string;
  diagnosis: string[]; summary: Array<[string, string]>; assumptions: Array<{ label: string; values: string[] }>; funnel: Array<[string, string]>;
  scenarioTable: { header: string[]; rows: string[][] }; differences: string; capacity: string[]; economics: Array<[string, string]>; levers: string[];
  sources: string[]; caveats: string[]; recommendations: string[]; recommendationsTitle: string;
}

const LABEL: Record<ScenarioKey, string> = { CONSERVATIVE: "Conservador", BASE: "Base", OPTIMISTIC: "Otimista" };
const U = UNAVAILABLE;

export { CAVEATS };


export function buildReportModel(i: ReportInput): ReportModel {
  const set = i.scenarios, base = set.BASE, r = i.results.BASE;
  const diagnosis: string[] = [];
  if (base.mode === "INVESTMENT") {
    diagnosis.push(r.sales === null
      ? "Com as premissas informadas não foi possível projetar vendas (dados ausentes)."
      : `Com investimento mensal em mídia de ${brl(base.mediaInvestment)}, o cenário Base projeta, em expectativa matemática, ${num(r.sales, 2)} venda(s) por mês, equivalentes a ${brl(r.contractedRevenue)} em faturamento contratado.`);
  } else {
    diagnosis.push(r.mediaInvestment === null
      ? "Com as premissas informadas não foi possível calcular o investimento necessário para a meta."
      : `Para a meta de ${brl(base.targetRevenue)} (${base.targetKind === "TOTAL" ? "receita total" : "receita incremental"}), o cenário Base indica investimento em mídia de ${brl(r.mediaInvestment)} por mês e ${num(r.salesWholeNeeded, 0)} venda(s) inteira(s) por mês.`);
  }
  if (r.netResult !== null) diagnosis.push(r.netResult >= 0 ? `Após os custos de aquisição informados, o resultado incremental esperado é de ${brl(r.netResult)} por mês.` : `Após os custos de aquisição informados, o resultado incremental esperado é negativo (${brl(r.netResult)} por mês) nas premissas do cenário Base.`);
  else diagnosis.push("Viabilidade econômica indisponível: faltam informações de margem ou custos de aquisição.");
  if (r.overCapacity) diagnosis.push(`Atenção: a projeção supera a capacidade operacional informada (${num(r.capacitySales, 1)} venda(s) por mês).`);

  const fields: Array<[string, (a: typeof base) => string]> = [
    ["Investimento em mídia (mês)", (a) => brl(a.mediaInvestment)], ["Meta de receita (mês)", (a) => brl(a.targetRevenue)], ["Honorários de marketing (mês)", (a) => brl(a.agencyFee)],
    ["Custo por entrada (lead, conversa ou visita)", (a) => brl(a.channels?.length ? blendedCpl(a.channels) : a.cpl)], ["Taxa de qualificação", (a) => pct(a.qualificationRate)], ["Taxa de agendamento", (a) => pct(a.schedulingRate)],
    ["Taxa de comparecimento", (a) => pct(a.showRate)], ["Taxa de fechamento", (a) => pct(a.closeRate)], ["Conversão global em venda", (a) => pct(a.conversionRate ?? null)], ["Ticket médio contratado", (a) => brl(a.avgTicket)],
    ["Receita atual (mês)", (a) => brl(a.currentRevenue)], ["Margem de contribuição", (a) => pct(a.contributionMargin)], ["Capacidade (vendas/mês)", (a) => num(a.capacitySales, 1)],
    ["Prazo médio de conversão (informativo)", (a) => (a.conversionDays === null ? U : `${a.conversionDays} dias`)],
  ];
  const showPlan = (a: typeof base, label: string) => !(label.startsWith("Meta") && a.mode !== "TARGET") && !(label.startsWith("Investimento") && a.mode !== "INVESTMENT");
  const assumptions = fields.filter(([l]) => showPlan(base, l)).map(([label, f]) => ({ label, values: SCENARIO_KEYS.map((k) => f(set[k])) }));

  const rows: Array<[string, (x: Results) => string]> = [
    ["Leads", (x) => num(x.leads)], ["Qualificados", (x) => num(x.qualified)], ["Agendamentos", (x) => num(x.scheduled)], ["Comparecimentos", (x) => num(x.attended)],
    ["Vendas esperadas", (x) => num(x.sales, 2)], ["Faturamento contratado", (x) => brl(x.contractedRevenue)], ["Investimento em mídia", (x) => brl(x.mediaInvestment)],
    ["CAC de mídia", (x) => brl(x.cacMedia)], ["CAC completo estimado", (x) => brl(x.cacFull)], ["Resultado após custos de aquisição", (x) => brl(x.netResult)],
  ];
  const diffs = explainDifferences(set);
  const usable = i.benchmarks.filter((b) => b.origin_class !== "OS_B2B_ACQUISITION");
  const sources = usable.map((b) => {
    const os = b.origin_class === "OS_CLIENT_DEMAND";
    const who = os ? "Dados operacionais agregados da Qarvon" : `${SOURCE_KINDS[b.source_kind]}: ${b.source}`;
    const per = b.period_start && b.period_end ? `período ${b.period_start} a ${b.period_end}` : `data ${b.reference_date}`;
    return `${METRICS[b.metric].label} — ${who} (${ORIGIN_LABEL[b.origin_class]}); ${per}; amostra ${b.sample_size ?? "não informada"}; confiança ${b.confidence === "HIGH" ? "alta" : b.confidence === "MEDIUM" ? "média" : "baixa"}; ${b.metric_definition}${isHypothesis(b) ? ` [${PLANNING_LABEL}: estimativa, não é média de mercado]` : ""}${b.is_demo ? " [DADO FICTÍCIO]" : ""}`;
  });
  if (sources.length === 0) sources.push("Nenhuma referência de benchmark foi vinculada: todas as premissas foram informadas manualmente.");

  return {
    title: i.name, company: i.companyName ?? "Empresa não identificada", date: new Date(i.createdAt).toLocaleDateString("pt-BR"), revision: i.revision, engineVersion: i.engineVersion,
    diagnosis,
    summary: [["Investimento em mídia (Base)", brl(r.mediaInvestment)], ["Meta de faturamento", base.mode === "TARGET" ? brl(base.targetRevenue) : "não aplicável (modo investimento)"], ["Faturamento contratado (Base)", brl(r.contractedRevenue)], ["Vendas esperadas (Base)", num(r.sales, 2)]],
    assumptions,
    funnel: [["Leads", num(r.leads)], ["Qualificados", num(r.qualified)], ["Agendamentos", num(r.scheduled)], ["Comparecimentos", num(r.attended)], ["Vendas esperadas", num(r.sales, 2)]],
    scenarioTable: { header: ["Indicador", ...SCENARIO_KEYS.map((k) => LABEL[k])], rows: rows.map(([l, f]) => [l, ...SCENARIO_KEYS.map((k) => f(i.results[k]))]) },
    differences: diffs.length === 0 ? "Os três cenários utilizam as mesmas premissas." : `Premissas que diferem entre os cenários: ${diffs.map((d) => d.key).join(", ")}.`,
    capacity: [r.capacitySales === null ? "Capacidade operacional não informada." : `Capacidade informada: ${num(r.capacitySales, 1)} venda(s) por mês.${r.overCapacity ? " A projeção do cenário Base ultrapassa esse limite." : r.overCapacity === false ? " A projeção do cenário Base está dentro do limite." : ""}`,
      r.maxRevenueWithinCapacity === null ? "" : `Faturamento contratado máximo dentro da capacidade: ${brl(r.maxRevenueWithinCapacity)}.`].filter(Boolean),
    economics: [["CAC de mídia", brl(r.cacMedia)], ["CAC completo estimado", brl(r.cacFull)], ["Retorno sobre mídia (contratado ÷ mídia)", r.roas === null ? U : `${num(r.roas, 2)}x`], ["Margem de contribuição incremental", brl(r.contributionMargin)],
      ["Resultado após custos de aquisição", brl(r.netResult)], ["Ponto de equilíbrio (vendas)", r.breakEvenSales === null ? U : `${num(r.breakEvenSales, 2)} (${r.breakEvenSalesWhole} inteiras)`], ["CPL máximo sustentável", brl(r.maxSustainableCpl)]],
    levers: r.levers.length === 0 ? ["Alavancas indisponíveis (premissas insuficientes)."] : r.levers.map((l) => `${l.label} (${l.change}): ${r.levers[0].metric === "mediaInvestment" ? "reduz a mídia necessária em" : "melhora o resultado em"} ${brl(l.benefit)} por mês — comparação padronizada, não previsão.`),
    sources, caveats: CAVEATS,
    recommendationsTitle: i.recommendationsTitle ?? "Recomendações do responsável comercial",
    recommendations: (i.recommendations ?? "").split("\n").map((l) => l.trim()).filter(Boolean),
  };
}
