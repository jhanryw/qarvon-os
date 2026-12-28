// Tipos de aviso do motor. Saldo, sincronização e os alertas antigos vêm de meta_marketing_alerts (a chave é o tipo
// do alerta); as variações de desempenho vêm de lib/intelligence/detectors. Sem tabela de catálogo.
import type { Topic } from "@/lib/notifications/engine";

export type Family = "report" | "technical" | "balance" | "performance";
export const FAMILY_LABEL: Record<Family, string> = { report: "Relatórios", technical: "Problemas técnicos", balance: "Saldo e orçamento", performance: "Desempenho" };

/** positive = boa notícia: avisa uma vez, sem reaviso diário nem "recuperado" */
export interface TypeDefinition { label: string; family: Family; topic: Topic; url: (clientId: string) => string; positive?: boolean }

const traffic = (id: string) => `/clientes/${id}?aba=trafego`;

const performance = (label: string, positive = false) => ({ label, family: "performance" as const, topic: "PERFORMANCE" as const, url: traffic, positive });

export const CATALOG = {
  DAILY_REPORT: { label: "Relatório diário", family: "report", topic: "SUMMARY", url: (id) => `/clientes/${id}?aba=notificacoes` },
  SYNC_FAILED: { label: "Falha na sincronização da Meta", family: "technical", topic: "SYNC", url: (id) => `/trafego-pago/${id}` },
  LOW_BALANCE: { label: "Saldo da conta de anúncios", family: "balance", topic: "BUDGET", url: traffic },
  PROJECTION_OVER_BUDGET: { label: "Projeção acima do orçamento", family: "balance", topic: "BUDGET", url: traffic },
  BUDGET_NEAR_EXHAUSTION: { label: "Orçamento do período quase atingido", family: "balance", topic: "BUDGET", url: traffic },
  PACE_TOO_FAST: { label: "Investimento acima do ritmo", family: "balance", topic: "BUDGET", url: traffic },
  PACE_TOO_SLOW: { label: "Investimento abaixo do ritmo", family: "balance", topic: "BUDGET", url: traffic },
  PERFORMANCE_CRITICAL: { label: "Desempenho crítico", family: "performance", topic: "PERFORMANCE", url: traffic },
  SPEND_WITHOUT_RESULT: { label: "Investimento sem resultado", family: "performance", topic: "PERFORMANCE", url: traffic },
  COST_UP: performance("Custo por resultado subiu"),
  COST_DOWN: performance("Custo por resultado caiu", true),
  VOLUME_DOWN: performance("Resultados caíram"),
  VOLUME_UP: performance("Resultados aumentaram", true),
  CTR_DOWN: performance("CTR de link caiu"),
  CPM_UP: performance("CPM subiu"),
  CPC_UP: performance("CPC de link subiu"),
  ROAS_DOWN: performance("ROAS caiu"),
  ROAS_UP: performance("ROAS aumentou", true),
  COST_ABOVE_LIMIT: performance("Custo acima do limite"),
} as const satisfies Record<string, TypeDefinition>;

export type TypeKey = keyof typeof CATALOG;
export const TYPE_KEYS = Object.keys(CATALOG) as TypeKey[];
export const isTypeKey = (value: string): value is TypeKey => value in CATALOG;
