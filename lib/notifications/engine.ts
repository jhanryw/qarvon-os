// Regras puras das notificações: o que avisar, para onde levar e o que aparece na tela bloqueada.
export type Topic = "SUMMARY" | "PERFORMANCE" | "BUDGET" | "SYNC" | "TEST";
export type Severity = "INFO" | "WARNING" | "CRITICAL";
export interface Candidate { topic: Topic; severity: Severity; title: string; body: string; url: string; dedupeKey: string }
export interface Preferences { summary: boolean; performance: boolean; budget: boolean; sync: boolean; hideDetails: boolean; quietStart: string | null; quietEnd: string | null }
export const DEFAULT_PREFERENCES: Preferences = { summary: true, performance: true, budget: true, sync: true, hideDetails: true, quietStart: null, quietEnd: null };
export const TOPIC_LABEL: Record<Topic, string> = { SUMMARY: "Resumo diário", PERFORMANCE: "Performance", BUDGET: "Verba", SYNC: "Operação", TEST: "Teste" };
export const FILTERS = { unread: "Não lidas", all: "Todas", performance: "Performance", budget: "Verba", operation: "Operação", archived: "Arquivadas" } as const;
export type Filter = keyof typeof FILTERS;
export const FILTER_TOPICS: Partial<Record<Filter, Topic[]>> = { performance: ["SUMMARY", "PERFORMANCE"], budget: ["BUDGET"], operation: ["SYNC"] };

export const fromBudgetEvent = (e: { id: string; kind: string; message: string; clientId: string }): Candidate => ({
  topic: "BUDGET", severity: e.kind === "LOW_3D" ? "WARNING" : "CRITICAL",
  title: e.kind === "DEPLETED" ? "Verba esgotada" : e.kind === "REMINDER" ? "Lembrete de verba" : "Verba acabando",
  body: e.message, url: `/clientes/${e.clientId}?aba=verba`, dedupeKey: `budget:${e.id}`,
});

/** uma vez por dia por condição, mesmo que o alerta resolva e reabra */
export function fromAlert(a: { type: string; contextKey: string; message: string; clientId: string; day: string }): Candidate | null {
  if (a.type === "SYNC_FAILED") return { topic: "SYNC", severity: "CRITICAL", title: "Falha de sincronização", body: a.message, url: `/trafego-pago/${a.clientId}`, dedupeKey: `sync:${a.clientId}:${a.day}` };
  if (a.type !== "PERFORMANCE_CRITICAL" && a.type !== "SPEND_WITHOUT_RESULT") return null;
  return {
    topic: "PERFORMANCE", severity: "CRITICAL", title: a.type === "PERFORMANCE_CRITICAL" ? "Desempenho crítico" : "Investimento sem resultado",
    body: a.message, url: `/clientes/${a.clientId}?aba=performance`, dedupeKey: `perf:${a.clientId}:${a.type}:${a.contextKey}:${a.day}`,
  };
}

export function fromReport(r: { date: string; monitored: number; critical: number; noResult: number; below: number; insufficient: number; budgetAccounts: number | null }): Candidate {
  const parts = [`${r.monitored} cliente(s)`, `${r.critical} crítico(s)`, `${r.noResult} modelo(s) com gasto sem resultado`, `${r.below} abaixo`, `${r.insufficient} sem dados suficientes`];
  if (r.budgetAccounts !== null) parts.push(`${r.budgetAccounts} conta(s) pedindo atenção na verba`);
  return { topic: "SUMMARY", severity: "INFO", title: "Resumo diário de performance", body: parts.join(" · "), url: "/trafego-pago/performance", dedupeKey: `summary:${r.date}` };
}

export function wantsPush(p: Preferences, topic: Topic): boolean {
  return topic === "TEST" ? true : { SUMMARY: p.summary, PERFORMANCE: p.performance, BUDGET: p.budget, SYNC: p.sync }[topic];
}

/** silêncio pode atravessar a meia-noite; verba crítica sempre passa */
export function isQuiet(p: Preferences, time: string, topic: Topic, severity: Severity): boolean {
  if (!p.quietStart || !p.quietEnd || topic === "TEST" || (topic === "BUDGET" && severity === "CRITICAL")) return false;
  const [from, to] = [p.quietStart.slice(0, 5), p.quietEnd.slice(0, 5)];
  return from <= to ? time >= from && time < to : time >= from || time < to;
}

export function payload(n: { id: string; topic: Topic; title: string; body: string; url: string }, hideDetails: boolean, unread: number) {
  return {
    title: hideDetails ? `Qarvon OS · ${TOPIC_LABEL[n.topic]}` : n.title,
    body: hideDetails ? "Há um novo aviso. Toque para abrir." : n.body.slice(0, 300),
    // o endereço não leva nome nem valor; o conteúdo exige sessão
    url: n.url, tag: n.id, unread,
  };
}

// O servidor faz POST no endereço informado pelo navegador: só serviços de push conhecidos.
const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.services\.mozilla\.com$/];
export function isPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

/** caminho interno seguro para redirecionar depois do login ou do toque */
export const safePath = (value: unknown): string | null => (typeof value === "string" && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(value) ? value : null);
