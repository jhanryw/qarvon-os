// Cascata: padrão (desligado) → agência → cliente. Campo ausente herda.
import { z } from "zod";
import { TYPE_KEYS, type TypeKey } from "@/lib/intelligence/catalog";
import type { ResultKind } from "@/lib/meta-marketing/results";

export const MODES = ["OFF", "SIMULATION", "ON"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = { OFF: "Desligado", SIMULATION: "Simulação", ON: "Ativo" };

export const INDICATOR_LABEL = {
  spend: "Valor investido", conversations: "Conversas", cpConversation: "Custo por conversa", leads: "Leads", cpl: "Custo por lead",
  purchases: "Compras", cpa: "Custo por compra", roas: "ROAS", ctrLink: "CTR de link", cpcLink: "CPC de link", ctr: "CTR geral", cpc: "CPC geral",
  vsPrev7: "Comparação com os 7 dias anteriores", vsDayBefore: "Comparação com o dia anterior", balance: "Saldo disponível", autonomy: "Autonomia estimada", goal: "Meta de custo/ROAS",
} as const;
export type Indicator = keyof typeof INDICATOR_LABEL;
export const INDICATORS = Object.keys(INDICATOR_LABEL) as Indicator[];
export const DEFAULT_INDICATORS = INDICATORS.filter((i) => i !== "ctr" && i !== "cpc");
// o texto que vai para o cliente não leva saldo, autonomia nem meta interna, a não ser que alguém marque
export const DEFAULT_SHARE_INDICATORS = DEFAULT_INDICATORS.filter((i) => i !== "balance" && i !== "autonomy" && i !== "goal");

/** variação mínima, em %, para avisar */
export const LIMIT_LABEL = { cost: "Custo por resultado", volume: "Volume de resultados", ctr: "Queda de CTR", cpm: "Alta de CPM", cpc: "Alta de CPC", roas: "ROAS" } as const;
export type LimitKey = keyof typeof LIMIT_LABEL;
export const LIMIT_KEYS = Object.keys(LIMIT_LABEL) as LimitKey[];
export const DEFAULT_LIMITS: Record<LimitKey, number> = { cost: 20, volume: 25, ctr: 20, cpm: 25, cpc: 25, roas: 20 };

export const KINDS = ["CONVERSATIONS", "LEADS", "PURCHASES"] as const satisfies readonly ResultKind[];
const pct = z.number().positive().max(1000);
const money = z.number().positive().max(1_000_000);

const typeKey = z.enum(TYPE_KEYS as [TypeKey, ...TypeKey[]]);
const schema = z.object({
  enabled: z.boolean().optional(), // só no cliente
  types: z.partialRecord(typeKey, z.enum(MODES)).optional(),
  activatedAt: z.partialRecord(typeKey, z.string()).optional(), // quando passou a Ativo (linha de base)
  indicators: z.array(z.enum(INDICATORS as [Indicator, ...Indicator[]])).optional(),
  shareIndicators: z.array(z.enum(INDICATORS as [Indicator, ...Indicator[]])).optional(),
  orgSummary: z.boolean().optional(), // só na agência; ausente = continua enviando o resumo geral
  objectives: z.array(z.enum(KINDS)).optional(), // ausente = todos os que tiverem campanha
  limits: z.partialRecord(z.enum(LIMIT_KEYS as [LimitKey, ...LimitKey[]]), pct).optional(),
  maxCost: z.partialRecord(z.enum(KINDS), money).optional(),
});
export type Settings = z.infer<typeof schema>;

/** configuração ilegível vale como vazia: nunca liga nada por engano */
export function parseSettings(value: unknown): Settings {
  const parsed = schema.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

export function effectiveMode(org: Settings, client: Settings | undefined, type: TypeKey): Mode {
  if (client?.enabled === false) return "OFF";
  return client?.types?.[type] ?? org.types?.[type] ?? "OFF";
}

export const activatedAt = (org: Settings, client: Settings | undefined, type: TypeKey): string | null =>
  client?.activatedAt?.[type] ?? org.activatedAt?.[type] ?? null;

export const indicatorsOf = (org: Settings, client?: Settings): Indicator[] => client?.indicators ?? org.indicators ?? DEFAULT_INDICATORS;
export const shareIndicatorsOf = (org: Settings, client?: Settings): Indicator[] => client?.shareIndicators ?? org.shareIndicators ?? DEFAULT_SHARE_INDICATORS;
export const objectivesOf = (org: Settings, client?: Settings): readonly ResultKind[] => client?.objectives ?? org.objectives ?? KINDS;
export const limitsOf = (org: Settings, client?: Settings): Record<LimitKey, number> => ({ ...DEFAULT_LIMITS, ...org.limits, ...client?.limits });
export const maxCostOf = (org: Settings, client?: Settings): Partial<Record<ResultKind, number>> => ({ ...org.maxCost, ...client?.maxCost });

/** marca o instante em que cada tipo passa a Ativo; `org` presente = gravando a configuração de um cliente */
export function withActivation(previous: Settings, next: Settings, now: Date, org?: Settings): Settings {
  const stamps = { ...previous.activatedAt };
  for (const type of TYPE_KEYS) {
    const before = org ? effectiveMode(org, previous, type) : effectiveMode(previous, undefined, type);
    const after = org ? effectiveMode(org, next, type) : effectiveMode(next, undefined, type);
    if (after === "ON" && before !== "ON") stamps[type] = now.toISOString();
  }
  return { ...next, activatedAt: stamps };
}
