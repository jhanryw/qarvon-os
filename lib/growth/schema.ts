import { z } from "zod";
import { SCENARIO_KEYS, type Assumptions, type ScenarioSet } from "@/lib/growth/engine";

// Validação de servidor: números finitos, não negativos, taxas em 0..1, CPL > 0.
const money = z.number().finite().min(0).max(1e12).nullable();
const rate = z.number().finite().min(0).max(1).nullable();
const days = z.number().finite().min(0).max(3650).nullable();

export const assumptionsSchema = z.object({
  mode: z.enum(["INVESTMENT", "TARGET"]),
  niche: z.string().trim().max(120).nullable().optional(),
  subNiche: z.string().trim().max(120).nullable().optional(),
  mediaInvestment: money,
  agencyFee: money,
  cpl: z.number().finite().gt(0).max(1e9).nullable(),
  qualificationRate: rate, schedulingRate: rate, showRate: rate, closeRate: rate,
  avgTicket: money, currentRevenue: money, targetRevenue: money,
  targetKind: z.enum(["INCREMENTAL", "TOTAL"]),
  contributionMargin: rate,
  extraCommercialCosts: money, capacitySales: money, conversionDays: days,
  realizedShare: rate, receivedShare: rate,
  conversionRate: rate.optional(),
  entryUnit: z.enum(["LEAD", "CONVERSATION", "VISIT", "PURCHASE"]).nullable().optional(),
  channels: z.array(z.object({ platform: z.string().trim().min(1).max(60), share: z.number().finite().min(0).max(1), cpl: z.number().finite().gt(0).max(1e9).nullable() }).strict()).max(4).nullable().optional(),
}).strict() satisfies z.ZodType<Assumptions>;

export const scenarioSetSchema = z.object({
  CONSERVATIVE: assumptionsSchema, BASE: assumptionsSchema, OPTIMISTIC: assumptionsSchema,
}).strict() satisfies z.ZodType<ScenarioSet>;

export const simulationInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome da simulação.").max(120),
  leadId: z.string().uuid().nullable(),
  benchmarkIds: z.array(z.string().uuid()).max(30),
  purpose: z.enum(["CLIENT_DEMAND", "B2B_ACQUISITION"]),
  companyName: z.string().trim().max(160).nullable(),
  recommendations: z.string().trim().max(4000).nullable(),
  scenarios: scenarioSetSchema,
});
export type SimulationInput = z.infer<typeof simulationInputSchema>;
export { SCENARIO_KEYS };
