import { z } from "zod";
import type { OriginClass } from "@/lib/growth/compat";

export const METRICS = {
  CPL: { label: "CPL (R$)", field: "cpl", kind: "money" },
  QUALIFICATION_RATE: { label: "Taxa de qualificação", field: "qualificationRate", kind: "rate" },
  SCHEDULING_RATE: { label: "Taxa de agendamento", field: "schedulingRate", kind: "rate" },
  SHOW_RATE: { label: "Taxa de comparecimento", field: "showRate", kind: "rate" },
  CLOSE_RATE: { label: "Taxa de fechamento", field: "closeRate", kind: "rate" },
  AVG_TICKET: { label: "Ticket médio (R$)", field: "avgTicket", kind: "money" },
  CONTRIBUTION_MARGIN: { label: "Margem de contribuição", field: "contributionMargin", kind: "rate" },
  CONVERSION_DAYS: { label: "Prazo de conversão (dias)", field: "conversionDays", kind: "days" },
} as const;
export type BenchmarkMetric = keyof typeof METRICS;
export const SOURCE_KINDS = {
  MARKET_RESEARCH: "Pesquisa de mercado", OWN_CAMPAIGN: "Campanhas próprias", CLIENT_CAMPAIGN: "Campanhas de clientes",
  BUSINESS_OWNER: "Dado fornecido pelo empresário", MANUAL_ASSUMPTION: "Premissa manual",
} as const;
export const CONFIDENCE = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta" } as const;

const metricKeys = Object.keys(METRICS) as [BenchmarkMetric, ...BenchmarkMetric[]];
const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

export const benchmarkInputSchema = z.object({
  niche: z.string().trim().min(1, "Informe o nicho.").max(120),
  sub_niche: opt(120), platform: opt(60), region: opt(120), objective: opt(120),
  period_start: date.nullable().optional().transform((v) => v || null), period_end: date.nullable().optional().transform((v) => v || null),
  metric: z.enum(metricKeys),
  value: z.number().finite().min(0),
  metric_definition: z.string().trim().min(1, "Descreva a definição da métrica.").max(500),
  source_kind: z.enum(Object.keys(SOURCE_KINDS) as [keyof typeof SOURCE_KINDS, ...(keyof typeof SOURCE_KINDS)[]]),
  source: z.string().trim().min(1, "Informe a fonte.").max(300),
  reference_date: date,
  sample_size: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
  confidence: z.enum(["LOW", "MEDIUM", "HIGH"]),
  is_demo: z.boolean().default(false),
  origin_class: z.enum(["EXTERNAL_MARKET", "MANUAL"]).default("MANUAL"),
  currency: z.string().length(3).default("BRL"),
  lead_definition: opt(300),
}).superRefine((b, ctx) => {
  if (METRICS[b.metric].kind === "rate" && b.value > 1) ctx.addIssue({ code: "custom", message: "Taxas devem estar entre 0 e 100%.", path: ["value"] });
  if (b.metric === "CPL" && b.value <= 0) ctx.addIssue({ code: "custom", message: "O CPL deve ser maior que zero.", path: ["value"] });
});
export type BenchmarkInput = z.input<typeof benchmarkInputSchema>;

export interface Benchmark {
  id: string; niche: string; sub_niche: string | null; platform: string | null; region: string | null; objective: string | null;
  period_start: string | null; period_end: string | null; metric: BenchmarkMetric; value: string; metric_definition: string;
  source_kind: keyof typeof SOURCE_KINDS; source: string; reference_date: string; sample_size: number | null; confidence: keyof typeof CONFIDENCE;
  is_demo: boolean; archived_at: string | null;
  origin_class: OriginClass; currency: string; lead_definition: string | null; import_ref: Record<string, unknown> | null; public_approved: boolean;
}
