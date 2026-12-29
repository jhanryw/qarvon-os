// Pushes de teste com os dados reais de um cliente: o mesmo texto do envio real (relatório de ontem e o que os
// detectores e alertas apontam agora). Não abre ocorrência, não grava relatório e não depende dos tipos ligados.
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { loadPositions } from "@/lib/ad-budget/load";
import { isTypeKey } from "@/lib/intelligence/catalog";
import { detect } from "@/lib/intelligence/detectors";
import { reconcile, REMINDER_HOUR } from "@/lib/intelligence/engine";
import { loadMetricData } from "@/lib/intelligence/metrics";
import { buildReport, reportNotice } from "@/lib/intelligence/report";
import { alertSignal, loadConfig } from "@/lib/intelligence/run";
import { all, type Db } from "@/lib/performance/load";
import type { Candidate } from "@/lib/notifications/engine";

const MAX_EVENTS = 3;

/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts */
export async function testNotices(db: Db, organizationId: string, client: { id: string; name: string }, timezone: string, now: Date): Promise<Candidate[]> {
  const today = dateInTimezone(timezone, now), yesterday = addDays(today, -1);
  const [config, data, alerts, positions] = await Promise.all([
    loadConfig(db, organizationId),
    loadMetricData(db, organizationId, now, 16),
    all<any>(() => db.from("meta_marketing_alerts").select("client_id, type, context_key, severity, message, first_seen_at")
      .eq("organization_id", organizationId).eq("client_id", client.id).is("resolved_at", null).order("id"), "alertas"),
    loadPositions(db, organizationId, now).catch(() => []),
  ]);
  const org = config?.org ?? {}, clients = config?.clients ?? new Map();
  const names = new Map([[client.id, client.name]]);

  const report = buildReport({
    clientId: client.id, clientName: client.name, date: yesterday, data, org, own: clients.get(client.id),
    balances: positions.filter((p) => p.clientId === client.id).map((p) => ({ accountName: p.accountName, currency: p.currency, available: p.available, autonomyDays: p.autonomyDays, verified: p.source === "VERIFIED" })),
  });
  const { signals } = detect(data, { yesterday, firstSeenAt: now.toISOString(), org, clients, names });
  const events = reconcile({
    signals: [...alerts.filter((a) => isTypeKey(a.type)).map((a) => alertSignal(a, client.name)), ...signals],
    open: [], today, hour: REMINDER_HOUR, now, clients: names, modeOf: () => "ON", activatedAtOf: () => null, newId: () => crypto.randomUUID(),
  }).flatMap((a) => (a.op === "create" && a.notify ? [a.notify] : []));

  return [reportNotice(client.id, client.name, yesterday, report.pushBody), ...events.slice(0, MAX_EVENTS)].map((n, i) => (
    { topic: "TEST", severity: "INFO", title: n.title, publicTitle: n.publicTitle, body: n.body, publicBody: n.publicBody, url: n.url, dedupeKey: `test:${client.id}:${now.getTime()}:${i}` }
  ));
}
