// Regras de compatibilidade entre a finalidade da simulação e a origem do benchmark.
// Pura (usada na interface e nos testes).
export type OriginClass = "OS_B2B_ACQUISITION" | "OS_CLIENT_DEMAND" | "EXTERNAL_MARKET" | "MANUAL";
export type Purpose = "CLIENT_DEMAND" | "B2B_ACQUISITION";

export const ORIGIN_LABEL: Record<OriginClass, string> = {
  OS_B2B_ACQUISITION: "Qarvon OS · aquisição de clientes da Qarvon (B2B)",
  OS_CLIENT_DEMAND: "Qarvon OS · geração de demanda para clientes",
  EXTERNAL_MARKET: "Mercado (externo)",
  MANUAL: "Informado manualmente",
};
export const PURPOSE_LABEL: Record<Purpose, string> = {
  CLIENT_DEMAND: "Demanda do cliente (consumidores do empresário)",
  B2B_ACQUISITION: "Aquisição de clientes da Qarvon (B2B)",
};

export interface BenchmarkLike { origin_class: OriginClass; currency: string }

export function checkCompatibility(purpose: Purpose, b: BenchmarkLike, currency = "BRL"): { ok: boolean; reason?: string } {
  if (b.currency !== currency) return { ok: false, reason: `Moeda ${b.currency} incompatível com ${currency}.` };
  if (purpose === "CLIENT_DEMAND" && b.origin_class === "OS_B2B_ACQUISITION")
    return { ok: false, reason: "CPL e taxas de aquisição de clientes da Qarvon não valem para a demanda de consumidores de um empresário." };
  if (purpose === "B2B_ACQUISITION" && b.origin_class === "OS_CLIENT_DEMAND")
    return { ok: false, reason: "Dados de demanda de clientes não valem para a aquisição B2B da Qarvon." };
  return { ok: true };
}
