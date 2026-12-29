// Regras puras das notificações: o que avisar, para onde levar e o que aparece na tela bloqueada.
export type Topic = "SUMMARY" | "PERFORMANCE" | "BUDGET" | "SYNC" | "TEST" | "LEAD" | "BOOKING";
export type Severity = "INFO" | "WARNING" | "CRITICAL";
export interface Candidate { topic: Topic; severity: Severity; title: string; body: string; publicBody?: string; url: string; dedupeKey: string; publicTitle?: string; occurrenceId?: string }
export interface Preferences { summary: boolean; performance: boolean; budget: boolean; sync: boolean; leads: boolean; bookings: boolean; leadName: boolean; hideDetails: boolean; quietStart: string | null; quietEnd: string | null }
export const DEFAULT_PREFERENCES: Preferences = { summary: true, performance: true, budget: true, sync: true, leads: true, bookings: true, leadName: true, hideDetails: true, quietStart: null, quietEnd: null };
export const TOPIC_LABEL: Record<Topic, string> = { SUMMARY: "Resumo diário", PERFORMANCE: "Performance", BUDGET: "Verba", SYNC: "Operação", TEST: "Teste", LEAD: "Novo lead", BOOKING: "Reunião" };
export const FILTERS = { unread: "Não lidas", all: "Todas", commercial: "Comercial", performance: "Performance", budget: "Verba", operation: "Operação", archived: "Arquivadas" } as const;
export type Filter = keyof typeof FILTERS;
export const FILTER_TOPICS: Partial<Record<Filter, Topic[]>> = { commercial: ["LEAD", "BOOKING"], performance: ["SUMMARY", "PERFORMANCE"], budget: ["BUDGET"], operation: ["SYNC"] };

/** texto da tela bloqueada de quem pediu para ocultar: diz o motivo, em vez de parecer um aviso sem dados */
export const HIDDEN_BODY = "Cliente e valores ocultos pela sua preferência. Para ver aqui, desmarque “Ocultar cliente e valores” em Notificações.";

/** "Cliente | acontecimento": o sistema do celular corta o que vem depois, não o começo */
export const clientTitle = (clientName: string | null | undefined, headline: string) => (clientName ? `${clientName} | ${headline}` : headline);

/** o título já traz o cliente: o texto não precisa repetir */
export function withoutClient(message: string, clientName: string | null | undefined): string {
  if (!clientName || !message.startsWith(clientName)) return message;
  const rest = message.slice(clientName.length).replace(/^\s*[·:|—-]\s*/, "");
  return rest ? rest[0].toUpperCase() + rest.slice(1) : message;
}

/** o acontecimento, com o número principal, a partir do texto do alerta de saldo, verba ou performance */
export function alertHeadline(type: string, message: string, fallback: string): string {
  const pct = message.match(/(\d+(?:,\d+)?)%/)?.[1];
  if (type === "LOW_BALANCE") {
    const what = message.includes("limite de gastos") ? "Limite de gastos" : "Saldo";
    if (/esgotad/.test(message)) return `${what} esgotado`;
    if (message.includes("menos de 1 dia")) return `${what} dura menos de 1 dia`;
    if (message.includes("menos de 2 dias")) return `${what} acaba amanhã`;
    if (message.includes("menos de 3 dias")) return `${what} acaba em 2 dias`;
  }
  if (type === "PROJECTION_OVER_BUDGET" && pct) return `Projeção em ${pct}% da verba`;
  if (type === "BUDGET_NEAR_EXHAUSTION" && pct) return `Verba ${pct}% consumida`;
  if (type === "PACE_TOO_FAST" && pct) return `Gasto ${pct}% acima do ritmo`;
  if (type === "PACE_TOO_SLOW" && pct) return `Gasto ${pct}% abaixo do ritmo`;
  if (type === "SPEND_WITHOUT_RESULT") return "Campanha sem resultados";
  if (type === "PERFORMANCE_CRITICAL") return "Desempenho crítico";
  if (type === "SYNC_FAILED") return "Falha na sincronização da Meta";
  return fallback;
}

export function fromBudgetEvent(e: { id: string; kind: string; message: string; clientId: string; clientName?: string }): Candidate {
  const headline = alertHeadline("LOW_BALANCE", e.message, e.kind === "REMINDER" ? "Lembrete de verba" : "Verba acabando");
  return {
    topic: "BUDGET", severity: e.kind === "LOW_3D" ? "WARNING" : "CRITICAL", title: clientTitle(e.clientName, headline), publicTitle: headline,
    body: withoutClient(e.message, e.clientName), publicBody: HIDDEN_BODY, url: `/clientes/${e.clientId}?aba=verba`, dedupeKey: `budget:${e.id}`,
  };
}

/** uma vez por dia por condição, mesmo que o alerta resolva e reabra */
export function fromAlert(a: { type: string; contextKey: string; message: string; clientId: string; day: string; clientName?: string }): Candidate | null {
  if (a.type !== "SYNC_FAILED" && a.type !== "PERFORMANCE_CRITICAL" && a.type !== "SPEND_WITHOUT_RESULT") return null;
  const headline = alertHeadline(a.type, a.message, a.type);
  const shared = { severity: "CRITICAL" as const, title: clientTitle(a.clientName, headline), publicTitle: headline, body: withoutClient(a.message, a.clientName), publicBody: HIDDEN_BODY };
  if (a.type === "SYNC_FAILED") return { ...shared, topic: "SYNC", url: `/trafego-pago/${a.clientId}`, dedupeKey: `sync:${a.clientId}:${a.day}` };
  return { ...shared, topic: "PERFORMANCE", url: `/clientes/${a.clientId}?aba=performance`, dedupeKey: `perf:${a.clientId}:${a.type}:${a.contextKey}:${a.day}` };
}

export function fromReport(r: { date: string; monitored: number; critical: number; noResult: number; below: number; insufficient: number; budgetAccounts: number | null }): Candidate {
  const parts = [`${r.monitored} cliente(s)`, `${r.critical} crítico(s)`, `${r.noResult} modelo(s) com gasto sem resultado`, `${r.below} abaixo`, `${r.insufficient} sem dados suficientes`];
  if (r.budgetAccounts !== null) parts.push(`${r.budgetAccounts} conta(s) pedindo atenção na verba`);
  return { topic: "SUMMARY", severity: "INFO", title: "Resumo diário da agência", body: parts.join(" · "), publicBody: HIDDEN_BODY, url: "/trafego-pago/performance", dedupeKey: `summary:${r.date}` };
}

export function wantsPush(p: Preferences, topic: Topic): boolean {
  return topic === "TEST" ? true : { SUMMARY: p.summary, PERFORMANCE: p.performance, BUDGET: p.budget, SYNC: p.sync, LEAD: p.leads, BOOKING: p.bookings }[topic];
}

// ---- captação comercial (sem telefone, e-mail ou respostas no aviso) ----
export type Qualification = "qualified" | "disqualified" | "pending";
export function fromLead(l: { leadId: string; name: string | null; formName: string; qualification: Qualification }): Candidate {
  return {
    topic: "LEAD", severity: "INFO",
    title: l.qualification === "qualified" ? "Novo lead qualificado" : l.qualification === "disqualified" ? "Novo lead desqualificado" : "Novo lead recebido",
    body: `${l.name?.trim() || "Contato sem nome"} — ${l.formName}.`, publicBody: `${l.formName} — novo contato recebido pelo formulário.`,
    url: `/crm?lead=${l.leadId}`, dedupeKey: `lead:${l.leadId}`,
  };
}

/** lead criado fora do formulário: integração (landing page), cadastro manual, calculadora ou agendamento */
export function fromAddedLead(l: { leadId: string; name: string | null; sourceName: string | null; dedupeKey: string }): Candidate {
  return {
    topic: "LEAD", severity: "INFO", title: "Novo lead recebido",
    body: `${l.name?.trim() || "Contato sem nome"} — ${l.sourceName ?? "sem origem informada"}.`, publicBody: "Um novo contato entrou no CRM.",
    url: `/crm?lead=${l.leadId}`, dedupeKey: l.dedupeKey,
  };
}

/** lead que já existia preencheu de novo: uma vez por submissão (dedupeKey da sessão) */
export function fromReturningLead(l: { leadId: string; name: string | null; formName: string; dedupeKey: string }): Candidate {
  return {
    topic: "LEAD", severity: "INFO", title: "Lead demonstrou interesse novamente",
    body: `${l.name?.trim() || "Contato sem nome"} — ${l.formName}.`, publicBody: `${l.formName} — novo preenchimento recebido.`,
    url: `/crm?lead=${l.leadId}`, dedupeKey: l.dedupeKey,
  };
}

/** "hoje, às 10h" / "amanhã, às 10h30" / "23/12, às 9h" no fuso informado */
export function meetingWhen(startsAt: string, timezone: string, now: Date): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(d);
  const at = new Date(startsAt);
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at).split(":");
  const date = day(at);
  const label = date === day(now) ? "hoje" : date === day(new Date(now.getTime() + 86_400_000)) ? "amanhã" : `${date.slice(8)}/${date.slice(5, 7)}`;
  return `${label}, às ${Number(h)}h${m === "00" ? "" : m}`;
}

export function fromBooking(b: { kind: "BOOKING_CREATED" | "BOOKING_CANCELLED" | "BOOKING_RESCHEDULED"; bookingId: string; typeName: string; when: string; dedupeKey: string }): Candidate {
  const [title, body] = b.kind === "BOOKING_CANCELLED" ? ["Reunião cancelada", `${b.typeName} — reunião de ${b.when} foi cancelada.`]
    : b.kind === "BOOKING_RESCHEDULED" ? ["Reunião reagendada", `${b.typeName} — nova data: ${b.when}.`]
    : ["Nova reunião agendada", `${b.typeName} — reunião confirmada para ${b.when}.`];
  return { topic: "BOOKING", severity: b.kind === "BOOKING_CANCELLED" ? "WARNING" : "INFO", title, body, publicBody: body, url: `/agenda/agendamentos?id=${b.bookingId}`, dedupeKey: b.dedupeKey };
}

/** silêncio pode atravessar a meia-noite; verba crítica sempre passa */
export function isQuiet(p: Preferences, time: string, topic: Topic, severity: Severity): boolean {
  if (!p.quietStart || !p.quietEnd || topic === "TEST" || (topic === "BUDGET" && severity === "CRITICAL")) return false;
  const [from, to] = [p.quietStart.slice(0, 5), p.quietEnd.slice(0, 5)];
  return from <= to ? time >= from && time < to : time >= from || time < to;
}

/** quem nunca salvou preferências: ADMIN vê cliente e valores na tela bloqueada; os demais papéis, não */
export const defaultPreferences = (role?: string): Preferences => ({ ...DEFAULT_PREFERENCES, hideDetails: role !== "ADMIN" });

/** título e corpo com cliente e valores, salvo se a pessoa pediu para ocultar */
export function payload(n: { id: string; topic: Topic; title: string; public_title?: string | null; body: string; public_body?: string | null; url: string }, p: Pick<Preferences, "hideDetails" | "leadName">, unread: number) {
  const hide = n.topic === "LEAD" ? !p.leadName : n.topic === "BOOKING" ? false : p.hideDetails;
  return {
    title: hide ? n.public_title ?? n.title : n.title,
    body: hide ? n.public_body ?? HIDDEN_BODY : n.body.slice(0, 300),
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
