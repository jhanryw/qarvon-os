import { SCOPE_FLOOR_MONTHLY, type SolutionKey } from "@/lib/commercial/catalog";

// Deal Builder (Plano Diretor §3). Calcula em centavos; margem de contribuição
// não é lucro líquido. Custo ausente => N/D, nunca zero presumido.
export const PRICING_VERSION = "pricing-1.0.0";

export interface DealTerms {
  solution: SolutionKey;
  months: number; // 1 para projeto pontual
  monthlyFee: number; // preço regular mensal (ou preço do projeto se months = 1)
  setupFee: number;
  discount: number; // R$ sobre o contrato (condição decisor)
  discountReason: string | null;
  credit: number; // crédito de Setup anterior, abatido uma única vez
  signal: number; // sinal, abatido integralmente
  installments: number; // parcelas do contrato (1 = à vista)
  taxRate: number | null;
  gatewayRate: number | null;
  monthlyDirectCost: number | null; // ferramentas, infraestrutura, terceiros
  founderHoursPerMonth: number | null;
  hourRate: number | null;
  setupDirectCost: number | null;
  targetMargin: number;
  exceptionReason: string | null;
}

export type DealIssue =
  | "COSTS_INCOMPLETE" | "NO_PRICE_MEETS_TARGET" | "REGULAR_BELOW_MINIMUM" | "BELOW_TARGET_MARGIN"
  | "BELOW_SCOPE_FLOOR" | "DISCOUNT_WITHOUT_REASON" | "INVALID_AMOUNTS";

export const ISSUE_LABELS: Record<DealIssue, string> = {
  COSTS_INCOMPLETE: "Informe todos os custos e taxas (zero só se for zero de verdade).",
  NO_PRICE_MEETS_TARGET: "Impostos, gateway e margem-alvo somam 100% ou mais: nenhum preço atende.",
  REGULAR_BELOW_MINIMUM: "O preço regular já fica abaixo do preço mínimo.",
  BELOW_TARGET_MARGIN: "Margem abaixo do alvo.",
  BELOW_SCOPE_FLOOR: "Mensalidade abaixo do piso de escopo do Performance.",
  DISCOUNT_WITHOUT_REASON: "Desconto exige contrapartida registrada.",
  INVALID_AMOUNTS: "Desconto, crédito e sinal não podem superar o contrato.",
};

// Só estas podem ser liberadas com justificativa de exceção.
const OVERRIDABLE: DealIssue[] = ["REGULAR_BELOW_MINIMUM", "BELOW_TARGET_MARGIN", "BELOW_SCOPE_FLOOR", "NO_PRICE_MEETS_TARGET"];

const cents = (n: number) => Math.round(n * 100);
const money = (c: number) => c / 100;

export function computeDeal(t: DealTerms) {
  const months = Math.max(1, Math.trunc(t.months));
  const regular = cents(t.monthlyFee) * months + cents(t.setupFee);
  const agreed = regular - cents(t.discount) - cents(t.credit);
  const issues: DealIssue[] = [];
  if (agreed <= 0 || cents(t.signal) > agreed) issues.push("INVALID_AMOUNTS");
  if (t.discount > 0 && !t.discountReason?.trim()) issues.push("DISCOUNT_WITHOUT_REASON");

  const known = [t.taxRate, t.gatewayRate, t.monthlyDirectCost, t.founderHoursPerMonth, t.hourRate, t.setupDirectCost].every((v) => v !== null);
  let directCost: number | null = null;
  let margin: number | null = null;
  let minimum: number | null = null;
  let maxDiscount: number | null = null;
  if (!known) issues.push("COSTS_INCOMPLETE");
  else {
    const monthly = cents(t.monthlyDirectCost!) + cents(t.founderHoursPerMonth! * t.hourRate!);
    directCost = monthly * months + cents(t.setupDirectCost!);
    const rates = t.taxRate! + t.gatewayRate!;
    if (agreed > 0) margin = (agreed * (1 - rates) - directCost) / agreed;
    const denom = 1 - rates - t.targetMargin;
    if (denom <= 1e-9) issues.push("NO_PRICE_MEETS_TARGET");
    else {
      minimum = Math.ceil(directCost / denom - 1e-6);
      maxDiscount = Math.max(0, regular - minimum);
      if (regular < minimum) issues.push("REGULAR_BELOW_MINIMUM");
    }
    if (margin !== null && margin < t.targetMargin - 1e-9) issues.push("BELOW_TARGET_MARGIN");
  }
  const effectiveMonthly = Math.round((agreed - cents(t.setupFee)) / months);
  if (t.solution === "PERFORMANCE" && effectiveMonthly < cents(SCOPE_FLOOR_MONTHLY)) issues.push("BELOW_SCOPE_FLOOR");

  const excepted = !!t.exceptionReason?.trim();
  const blocking = issues.filter((i) => !(excepted && OVERRIDABLE.includes(i)));

  // parcelas: o sinal é abatido do total; a última parcela absorve o arredondamento
  const n = Math.max(1, Math.trunc(t.installments));
  const rest = Math.max(0, agreed - cents(t.signal));
  const base = Math.floor(rest / n);
  const schedule = Array.from({ length: n }, (_, i) => money(i === n - 1 ? rest - base * (n - 1) : base));

  return {
    version: PRICING_VERSION,
    regularTotal: money(regular),
    contractTotal: money(agreed), // TCV líquido de desconto e crédito: valor contratual, não caixa
    mrr: money(effectiveMonthly),
    directCost: directCost === null ? null : money(directCost),
    margin,
    minimumPrice: minimum === null ? null : money(minimum),
    maxDiscount: maxDiscount === null ? null : money(maxDiscount),
    signal: t.signal,
    schedule,
    issues,
    blocking,
    canIssueProposal: blocking.length === 0,
  };
}
export type DealResult = ReturnType<typeof computeDeal>;
