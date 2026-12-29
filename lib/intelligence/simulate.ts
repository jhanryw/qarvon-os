// "O que teria sido enviado" num período, com os mesmos detectores, reconciliador e texto de relatório, em memória.
// Não grava e não envia nada. Considera todos os tipos de desempenho ativos e o relatório diário ligado.
import { addDays } from "@/lib/meta-marketing/dates";
import { detect } from "@/lib/intelligence/detectors";
import { reconcile, type Occurrence, REMINDER_HOUR } from "@/lib/intelligence/engine";
import { buildReport, reportNotice } from "@/lib/intelligence/report";
import { payload } from "@/lib/notifications/engine";
import type { Settings } from "@/lib/intelligence/config";
import type { MetricData } from "@/lib/intelligence/metrics";
import type { TypeKey } from "@/lib/intelligence/catalog";

export const SIMULATED_TIME = `${String(REMINDER_HOUR).padStart(2, "0")}:00`;

export interface SimulatedNotice {
  date: string; time: string; clientId: string; type: TypeKey; kind: "report" | "open" | "stage" | "daily" | "resolved";
  title: string; body: string; // exatamente como o aparelho recebe
  details: string[];
}

export function simulate(data: MetricData, input: { today: string; days: number; org: Settings; clients: Map<string, Settings>; names: Map<string, string> }): SimulatedNotice[] {
  const names = new Map([...input.names].filter(([id]) => input.clients.get(id)?.enabled !== false));
  // no passado não se sabe o estado das sincronizações: dias gravados pela metade continuam sendo descartados
  const past: MetricData = { ...data, accounts: data.accounts.map((a) => ({ ...a, fresh: true })) };
  let open: Occurrence[] = [];
  let seq = 0;
  const notices: SimulatedNotice[] = [];
  const details = new Map<string, string[]>();
  const sent = (n: Parameters<typeof reportNotice>[3], title: string) => {
    const p = payload({ id: "", topic: "SUMMARY", title, body: n, url: "" }, { hideDetails: false, leadName: true }, 0);
    return { title: p.title, body: p.body };
  };

  for (let i = input.days - 1; i >= 0; i--) {
    const today = addDays(input.today, -i), yesterday = addDays(today, -1);
    for (const clientId of new Set(past.groups.filter((g) => names.has(g.clientId) && g.days.some((d) => d.date === yesterday && d.spend > 0)).map((g) => g.clientId))) {
      const report = buildReport({ clientId, clientName: names.get(clientId)!, date: yesterday, data: past, org: input.org, own: input.clients.get(clientId), balances: [] });
      const notice = reportNotice(clientId, names.get(clientId)!, yesterday, report.pushBody);
      notices.push({ date: today, time: SIMULATED_TIME, clientId, type: "DAILY_REPORT", kind: "report", ...sent(notice.body, notice.title), details: report.internalText.split("\n").filter(Boolean) });
    }

    const { signals, skipped, current } = detect(past, { yesterday, firstSeenAt: `${today}T00:00:00.000Z`, org: input.org, clients: input.clients, names, historical: true });
    for (const s of signals) details.set(`${s.clientId}|${s.type}|${s.subject}`, s.details ?? []);
    const actions = reconcile({
      signals, open, today, hour: REMINDER_HOUR, now: new Date(`${today}T11:00:00Z`), clients: names, newId: () => `s${++seq}`,
      modeOf: () => "ON", activatedAtOf: () => null, currentOf: (o) => current.get(`${o.clientId}|${o.type}|${o.subject}`), absent: (o) => skipped.get(`${o.clientId}|${o.subject}`) ?? "notify",
    });
    const byId = new Map(open.map((o) => [o.id, o]));
    for (const a of actions) {
      if (a.notify) {
        const o = a.op === "create" ? a.row : byId.get(a.id)!;
        const known = details.get(`${o.clientId}|${o.type}|${o.subject}`) ?? [];
        notices.push({
          date: today, time: SIMULATED_TIME, clientId: o.clientId, type: o.type, kind: a.op === "resolve" ? "resolved" : (a.notify.dedupeKey.split(":").at(-1) as "open" | "daily"),
          ...sent(a.notify.body, a.notify.title), details: a.op === "resolve" ? ["Última comparação que mostrou o problema:", ...known] : known,
        });
      }
      if (a.op === "create") byId.set(a.row.id, { ...a.row, ...(a.notify ? { notifiedAt: today, lastNotifiedOn: today } : {}) });
      else if (a.op === "update") byId.set(a.id, { ...byId.get(a.id)!, ...a.patch, ...a.after });
      else byId.delete(a.id);
    }
    open = [...byId.values()];
  }
  return notices;
}

export interface Filters { clientId?: string; type?: string }
export function summarize(notices: SimulatedNotice[], filters: Filters = {}) {
  const list = notices.filter((n) => (!filters.clientId || n.clientId === filters.clientId) && (!filters.type || n.type === filters.type));
  const count = (key: (n: SimulatedNotice) => string) => {
    const out = new Map<string, number>();
    for (const n of list) out.set(key(n), (out.get(key(n)) ?? 0) + 1);
    return [...out].sort((a, b) => b[1] - a[1]);
  };
  return { list, total: list.length, byClient: count((n) => n.clientId), byType: count((n) => n.type) };
}
