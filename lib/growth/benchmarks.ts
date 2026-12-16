import { z } from "zod";
import type { OriginClass } from "@/lib/growth/compat";

// field = premissa do motor preenchida pela referência (null = só referência de desempenho).
export const METRICS = {
  CPL: { label: "CPL (R$)", field: "cpl", kind: "money" },
  COST_PER_CONVERSATION: { label: "Custo por conversa iniciada (R$)", field: "cpl", kind: "money" },
  COST_PER_QUALIFIED_LEAD: { label: "Custo por lead qualificado (R$)", field: null, kind: "money" },
  COST_PER_APPOINTMENT: { label: "Custo por agendamento (R$)", field: null, kind: "money" },
  CPA_PURCHASE: { label: "CPA de compra (R$)", field: "cpl", kind: "money" },
  CAC: { label: "CAC (R$)", field: null, kind: "money" },
  CPC: { label: "CPC (R$)", field: "cpl", kind: "money" },
  CPM: { label: "CPM (R$)", field: null, kind: "money" },
  CTR: { label: "CTR", field: null, kind: "rate" },
  QUALIFICATION_RATE: { label: "Taxa de qualificação", field: "qualificationRate", kind: "rate" },
  SCHEDULING_RATE: { label: "Taxa de agendamento", field: "schedulingRate", kind: "rate" },
  SHOW_RATE: { label: "Taxa de comparecimento", field: "showRate", kind: "rate" },
  CLOSE_RATE: { label: "Taxa de fechamento", field: "closeRate", kind: "rate" },
  LEAD_TO_SALE: { label: "Conversão em venda (global)", field: "conversionRate", kind: "rate" },
  ECOMMERCE_CONVERSION: { label: "Conversão de e-commerce", field: "conversionRate", kind: "rate" },
  ROAS: { label: "ROAS (x)", field: null, kind: "ratio" },
  AVG_TICKET: { label: "Ticket médio (R$)", field: "avgTicket", kind: "money" },
  CONTRIBUTION_MARGIN: { label: "Margem de contribuição", field: "contributionMargin", kind: "rate" },
  CONVERSION_DAYS: { label: "Prazo de conversão (dias)", field: "conversionDays", kind: "days" },
} as const;
export const CONVERSION_TYPES = { LEAD: "Lead de formulário", CONVERSATION: "Conversa iniciada", VISIT: "Visita/clique", QUALIFIED_LEAD: "Lead qualificado", APPOINTMENT: "Agendamento", PURCHASE: "Compra" } as const;
export type ConversionType = keyof typeof CONVERSION_TYPES;
export type BenchmarkMetric = keyof typeof METRICS;
export const SOURCE_KINDS = {
  MARKET_RESEARCH: "Pesquisa de mercado", OWN_CAMPAIGN: "Campanhas próprias", CLIENT_CAMPAIGN: "Campanhas de clientes",
  BUSINESS_OWNER: "Dado fornecido pelo empresário", MANUAL_ASSUMPTION: "Premissa manual",
} as const;
export const CONFIDENCE = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta" } as const;

const metricKeys = Object.keys(METRICS) as [BenchmarkMetric, ...BenchmarkMetric[]];
const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);
const num = z.number().finite().min(0).nullable().optional().transform((v) => v ?? null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

export const benchmarkInputSchema = z.object({
  niche: z.string().trim().min(1, "Informe o nicho.").max(120),
  sub_niche: opt(120), platform: opt(60), region: opt(120), objective: opt(120),
  period_start: date.nullable().optional().transform((v) => v || null), period_end: date.nullable().optional().transform((v) => v || null),
  metric: z.enum(metricKeys),
  value: z.number().finite().min(0),
  value_low: num, value_high: num,
  // ausente = não alterar; null = limpar
  suggested_target: z.number().finite().positive().nullable().optional(),
  is_midpoint: z.boolean().default(false), is_approximation: z.boolean().default(false), is_preferred: z.boolean().default(false),
  business_model: opt(80),
  conversion_type: z.enum(Object.keys(CONVERSION_TYPES) as [ConversionType, ...ConversionType[]]).nullable().optional().transform((v) => v || null),
  source_url: z.string().trim().max(500).regex(/^https?:\/\//i, "A URL deve começar com http(s)://.").nullable().optional().or(z.literal("").transform(() => null)).transform((v) => v || null),
  methodology: opt(1000),
  reviewed_at: date.nullable().optional().transform((v) => v || null),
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
  if (METRICS[b.metric].kind === "rate" && (b.value_high ?? 0) > 1) ctx.addIssue({ code: "custom", message: "Taxas devem estar entre 0 e 100%.", path: ["value_high"] });
  const cost = METRICS[b.metric].kind === "money" && !["AVG_TICKET"].includes(b.metric);
  if (cost && (b.value <= 0 || b.value_low === 0)) ctx.addIssue({ code: "custom", message: "Custos devem ser maiores que zero.", path: ["value"] });
  if (b.value_low !== null && b.value_high !== null && b.value_low > b.value_high) ctx.addIssue({ code: "custom", message: "A faixa inferior é maior que a superior.", path: ["value_low"] });
});
export type BenchmarkInput = z.input<typeof benchmarkInputSchema>;

export interface Benchmark {
  id: string; niche: string; sub_niche: string | null; platform: string | null; region: string | null; objective: string | null;
  period_start: string | null; period_end: string | null; metric: BenchmarkMetric; value: string; metric_definition: string;
  source_kind: keyof typeof SOURCE_KINDS; source: string; reference_date: string; sample_size: number | null; confidence: keyof typeof CONFIDENCE;
  is_demo: boolean; archived_at: string | null;
  origin_class: OriginClass; currency: string; lead_definition: string | null; import_ref: Record<string, unknown> | null; public_approved: boolean;
  value_low?: string | null; value_high?: string | null; is_midpoint?: boolean; is_approximation?: boolean; is_preferred?: boolean;
  business_model?: string | null; suggested_target?: string | null; import_key?: string | null; conversion_type?: ConversionType | null; source_url?: string | null; methodology?: string | null; reviewed_at?: string | null; version?: number;
}

// Premissa sem validação: nunca é apresentada como média de mercado nem sustenta alerta crítico sozinha.
export const PLANNING_LABEL = "Referência inicial de planejamento";
export const isHypothesis = (b: Pick<Benchmark, "source_kind" | "is_approximation">) => b.source_kind === "MANUAL_ASSUMPTION" || !!b.is_approximation;
// Carga inicial intocada: perde para qualquer referência cadastrada ou revisada por alguém.
export const isUntouchedSeed = (b: Pick<Benchmark, "import_key" | "version">) => !!b.import_key?.startsWith("seed|") && (b.version ?? 1) === 1;

export interface Niche { id: string; slug: string; name: string; category: string; synonyms: string[]; funnel_model: string; active: boolean }
