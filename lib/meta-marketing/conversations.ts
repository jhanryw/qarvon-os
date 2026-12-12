import { consolidateResultKind, costPerResult, type ResultConsolidation, type ResultUnit } from "@/lib/meta-marketing/results";
import { percentChange } from "@/lib/meta-marketing/reports";
import type { Metric } from "@/lib/meta-marketing/types";

// "Conversas iniciadas" / "Custo por conversa" (docs/specs/03 §3): evento
// `onsite_conversion.messaging_conversation_started_7d`; custo = investimento
// ÷ conversas — o mesmo cálculo de `cost_per_action_type` da Meta para esse
// action_type, por isso o valor da API não é armazenado (custo diário não
// é somável nem tem média válida).
//
// Elegibilidade é do CONJUNTO (results.ts: meta de desempenho CONVERSATIONS;
// destino de mensagens sozinho não basta). A consolidação usa apenas
// insights de conjunto, nunca campanha+conjunto juntos.
export const costPerConversation = costPerResult;

export type ConversationConsolidation = ResultConsolidation;

export function consolidateConversations(units: ResultUnit[]): ConversationConsolidation {
  return consolidateResultKind(units, "CONVERSATIONS");
}

export function conversationCoverageText(c: ConversationConsolidation, currencyFmt: (v: number) => string): string | null {
  if (!c.partial) return null;
  return `Dados parciais: indicador calculado com ${c.withDataCount} de ${c.eligibleCount} conjuntos elegíveis. Investimento considerado ${currencyFmt(c.spendConsidered)}; excluído por indisponibilidade da métrica ${currencyFmt(c.spendExcluded)}.`;
}

export interface ConversationComparison {
  conversationsChange: number | null;
  costChange: number | null;
  notes: string[];
}

// Mesma metodologia nos dois períodos (mesma classificação atual dos
// conjuntos, mesma consolidação ponderada). Variação =
// (atual − anterior) ÷ anterior × 100 via percentChange (null quando o
// anterior é nulo/zero).
export function compareConversationPeriods(
  current: ConversationConsolidation,
  previous: ConversationConsolidation,
): ConversationComparison {
  const notes: string[] = [];
  const hasCurrent = current.withDataCount > 0;
  const hasPrevious = previous.withDataCount > 0;
  if (previous.eligibleCount === 0) notes.push("Sem conjuntos de conversas no período anterior.");
  else if (!hasPrevious) notes.push("Período anterior sem dados de conversas.");
  else if (previous.results === 0) notes.push("Período anterior sem conversas: variação não calculável.");
  if (current.partial || previous.partial) notes.push("Cobertura parcial em um dos períodos: comparação indicativa.");
  const conv: Metric = hasCurrent ? current.results : null;
  const prevConv: Metric = hasPrevious ? previous.results : null;
  return {
    conversationsChange: percentChange(conv, prevConv),
    costChange: percentChange(current.costPerResult, previous.costPerResult),
    notes,
  };
}

export interface CurrencyConversations {
  currency: string;
  current: ConversationConsolidation;
  previous: ConversationConsolidation;
  comparison: ConversationComparison;
}

// Um consolidado por moeda — nunca um custo único entre moedas sem
// metodologia de conversão definida. Cada item traz a moeda da conta.
export function consolidateConversationsByCurrency(
  items: { currency: string; current: ResultUnit; previous: ResultUnit }[],
): CurrencyConversations[] {
  const byCurrency = new Map<string, { current: ResultUnit[]; previous: ResultUnit[] }>();
  for (const item of items) {
    const bucket = byCurrency.get(item.currency) ?? { current: [], previous: [] };
    bucket.current.push(item.current);
    bucket.previous.push(item.previous);
    byCurrency.set(item.currency, bucket);
  }
  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, units]) => {
      const current = consolidateConversations(units.current);
      const previous = consolidateConversations(units.previous);
      return { currency, current, previous, comparison: compareConversationPeriods(current, previous) };
    });
}
