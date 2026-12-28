import { z } from "zod";
import { BLOCKERS, CRITERIA, type BlockerKey } from "@/lib/commercial/score";
import { MODULES, SOLUTIONS, TARGET_MARGIN, type ModuleKey, type SolutionKey } from "@/lib/commercial/catalog";

const text = (max: number) => z.string().trim().max(max).default("");
const money = z.number().finite().min(0).max(1e10);
const nmoney = money.nullable();
const rate = z.number().finite().min(0).max(1).nullable();

export const diagnosisSchema = z.object({
  company: text(160),
  segment: text(120), // texto livre: qualquer mercado; vazio = sem classificação
  niches: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  location: text(160),
  decisionMakers: text(400),
  objective: text(600),
  facts: text(4000), // confirmados
  assumptions: text(4000), // suposições a validar
  bottlenecks: text(2000),
  objections: text(2000),
  pending: text(2000),
  sources: text(2000),
  grades: z.object(Object.fromEntries(CRITERIA.map((c) => [c.key, z.number().int().min(0).max(3).nullable().default(null)]))).strict(),
  justification: text(2000),
  blockers: z.array(z.enum(Object.keys(BLOCKERS) as [BlockerKey, ...BlockerKey[]])).default([]),
}).strict();
export type Diagnosis = z.infer<typeof diagnosisSchema>;

export const dealSchema = z.object({
  clientName: z.string().trim().min(1, "Informe o nome do cliente.").max(160),
  niches: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  solution: z.enum(Object.keys(SOLUTIONS) as [SolutionKey, ...SolutionKey[]]),
  modules: z.array(z.enum(MODULES.map((m) => m.key) as [ModuleKey, ...ModuleKey[]])).min(1, "Selecione o escopo."),
  // texto para o cliente (nunca reaproveitar notas internas)
  objective: z.string().trim().min(1, "Descreva o objetivo.").max(800),
  diagnosisSummary: z.string().trim().min(1, "Resuma o diagnóstico para o cliente.").max(2000),
  months: z.number().int().min(1).max(36),
  monthlyFee: money,
  setupFee: money,
  discount: money,
  discountReason: z.string().trim().max(400).nullable(),
  credit: money,
  signal: money,
  installments: z.number().int().min(1).max(36),
  paymentMethod: z.string().trim().max(200),
  validityHours: z.number().int().min(1).max(720),
  taxRate: rate,
  gatewayRate: rate,
  monthlyDirectCost: nmoney,
  founderHoursPerMonth: z.number().finite().min(0).max(744).nullable(),
  hourRate: nmoney,
  setupDirectCost: nmoney,
  targetMargin: z.number().min(0).max(0.95).default(TARGET_MARGIN),
  exceptionReason: z.string().trim().max(600).nullable(),
  simulation: z.object({
    mediaInvestment: nmoney,
    extraCosts: nmoney,
    cpl: z.number().finite().gt(0).max(1e9).nullable(),
    conversionRate: rate,
    capacitySales: nmoney,
    avgTicket: nmoney,
    contributionMargin: rate,
    source: z.string().trim().max(600),
  }).strict(),
}).strict();
export type DealInput = z.infer<typeof dealSchema>;
