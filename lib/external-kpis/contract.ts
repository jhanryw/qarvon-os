import { z } from "zod";

// Contrato v1 do ERP da Santtorini (docs/stabilization-2027/10-santtorini-integration.md).
// Nunca aceita campos pessoais: o schema é estrito e só conhece indicadores agregados.
export const ALLOWED_KEYS = [
  "gross_revenue", "net_revenue", "gross_margin", "result", "cash", "orders", "avg_ticket",
  "stock_units", "stock_value", "sales_retail", "sales_wholesale", "sales_marketplace", "media_spend", "roas",
] as const;

const metricSchema = z.object({
  key: z.enum(ALLOWED_KEYS),
  value: z.number().finite().nullable(), // null = indisponível; nunca 0 por falta de dado
  unit: z.enum(["BRL", "UNIT", "RATIO", "PERCENT"]),
  reliability: z.enum(["OK", "PARTIAL", "UNAVAILABLE"]),
  note: z.string().max(200).nullable().optional(),
}).strict();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const kpiResponseSchema = z.object({
  version: z.literal("1"),
  snapshot_id: z.string().min(1).max(80),
  generated_at: z.string().datetime({ offset: true }),
  timezone: z.string().min(1).max(60),
  currency: z.string().regex(/^[A-Z]{3}$/),
  period: z.object({ from: isoDate, to: isoDate }).strict(),
  metrics: z.array(metricSchema).max(50),
}).strict().refine((r) => r.period.to >= r.period.from, { message: "período inválido" })
  .refine((r) => new Set(r.metrics.map((m) => m.key)).size === r.metrics.length, { message: "indicador duplicado" })
  // valor ausente nunca pode vir marcado como confiável
  .refine((r) => r.metrics.every((m) => m.value !== null || m.reliability === "UNAVAILABLE"), { message: "valor nulo exige UNAVAILABLE" });

export type KpiResponse = z.infer<typeof kpiResponseSchema>;

export type Freshness = "FRESH" | "STALE" | "NEVER";
// Desatualizado se o último snapshot válido é mais antigo que maxAgeHours (padrão 6h).
export function freshness(generatedAt: string | null, now = new Date(), maxAgeHours = 6): Freshness {
  if (!generatedAt) return "NEVER";
  return now.getTime() - new Date(generatedAt).getTime() > maxAgeHours * 3_600_000 ? "STALE" : "FRESH";
}
