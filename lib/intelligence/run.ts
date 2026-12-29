// Liga o reconciliador ao banco. Só service role. Idempotente: ocorrência aberta é única no banco e o aviso
// é único por (pessoa, chave), então duas execuções simultâneas ou uma queda no meio não repetem push.
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { loadPositions } from "@/lib/ad-budget/load";
import { DETECTOR_TYPES, detect, type Detection } from "@/lib/intelligence/detectors";
import { loadMetricData, type MetricData } from "@/lib/intelligence/metrics";
import { buildReport, reportNotice } from "@/lib/intelligence/report";
import { localTime } from "@/lib/performance/report";
import { all, type Db } from "@/lib/performance/load";
import { CATALOG, isTypeKey, TYPE_KEYS, type TypeKey } from "@/lib/intelligence/catalog";
import { activatedAt, effectiveMode, parseSettings, type Settings } from "@/lib/intelligence/config";
import { REMINDER_HOUR, reconcile, type Occurrence, type OccurrenceRow, type Signal } from "@/lib/intelligence/engine";
import { alertHeadline, withoutClient, type Candidate } from "@/lib/notifications/engine";

// Decisão do proprietário (28/12/2026): avisos gerenciais só para ADMIN.
export const INTELLIGENCE_RECIPIENT_ROLES = ["ADMIN"];

/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts */
const check = <T,>({ data, error }: { data: T; error: unknown }, what: string): T => {
  if (error) throw new Error(`motor: falha em ${what}`);
  return data;
};

export interface IntelligenceConfig { org: Settings; clients: Map<string, Settings> }

/** null = motor indisponível (migration ainda não aplicada): o push atual segue como está */
export async function loadConfig(db: Db, organizationId: string): Promise<IntelligenceConfig | null> {
  const [org, clients] = await Promise.all([
    db.from("notification_settings").select("config").eq("organization_id", organizationId).maybeSingle(),
    db.from("client_notification_settings").select("client_id, config").eq("organization_id", organizationId),
  ]);
  if (org.error || clients.error) {
    const code = (org.error ?? clients.error)?.code;
    if (code === "42P01" || code === "PGRST205") return null;
    throw new Error("motor: falha em configurações");
  }
  return { org: parseSettings(org.data?.config), clients: new Map((clients.data as any[]).map((c) => [c.client_id, parseSettings(c.config)])) };
}

/** o motor está ativo para este cliente e tipo? (o caminho antigo de push não repete o aviso) */
export const handledByEngine = (config: IntelligenceConfig | null, clientId: string, type: string) =>
  config !== null && isTypeKey(type) && effectiveMode(config.org, config.clients.get(clientId), type) === "ON";

const toColumns = (row: Partial<OccurrenceRow>) => {
  const names: Partial<Record<keyof OccurrenceRow, string>> = { clientId: "client_id", firstDetectedAt: "first_detected_at", lastDetectedAt: "last_detected_at", notifiedAt: "notified_at", lastNotifiedOn: "last_notified_on" };
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [names[k as keyof OccurrenceRow] ?? k, v]));
};

export type Deliver = (db: Db, organizationId: string, list: Candidate[], profileIds: string[], options: { redeliver: true }) => Promise<unknown>;

const DETECTION_DAYS = 16;
const REPORT_WAIT_UNTIL = 10; // sem sincronização completa, o relatório espera até esta hora e então avisa a falta

// Métricas só são relidas quando algo mudou (sincronização, configuração, dia, chegada das 8h). Perder este
// registro num reinício apenas reavalia uma vez: tudo é idempotente.
const evaluated = new Map<string, string>();

const TOUCH_AFTER_MS = 3_600_000; // sem mudança, "visto por último" é regravado no máximo de hora em hora

export async function runIntelligence(db: Db, organizationId: string, timezone: string, now: Date, deliver: Deliver): Promise<void> {
  const config = await loadConfig(db, organizationId);
  if (!config) return;
  const openRows = await all<any>(() => db.from("notification_occurrences")
    .select("id, client_id, type, subject, stage, severity, title, body, simulated, last_detected_at, notified_at, last_notified_on")
    .eq("organization_id", organizationId).is("resolved_at", null).order("id"), "ocorrências");
  const anyOn = [config.org, ...config.clients.values()].some((s) => Object.values(s.types ?? {}).some((m) => m !== "OFF"));
  if (!anyOn && !openRows.length) return;

  const today = dateInTimezone(timezone, now);
  const [alerts, clients, profiles] = await Promise.all([
    all<any>(() => db.from("meta_marketing_alerts").select("client_id, type, context_key, severity, message, first_seen_at")
      .eq("organization_id", organizationId).is("resolved_at", null).order("id"), "alertas"),
    all<any>(() => db.from("clients").select("id, trade_name, status, archived_at").eq("organization_id", organizationId).order("id"), "clientes"),
    db.from("profiles").select("id").eq("organization_id", organizationId).eq("active", true).in("role", INTELLIGENCE_RECIPIENT_ROLES),
  ]);
  const recipients = check<any[]>(profiles, "destinatários").map((p) => p.id);

  const open: Occurrence[] = openRows.filter((o) => isTypeKey(o.type)).map((o) => ({
    id: o.id, clientId: o.client_id, type: o.type, subject: o.subject, stage: o.stage, severity: o.severity, title: o.title, body: o.body,
    simulated: o.simulated, notifiedAt: o.notified_at, lastNotifiedOn: o.last_notified_on,
  }));

  const hour = Number(localTime(timezone, now).slice(0, 2));
  const names = new Map<string, string>(clients.filter((c) => c.status === "ACTIVE" && !c.archived_at).map((c) => [c.id, c.trade_name]));
  const signals: Signal[] = alerts.filter((a) => isTypeKey(a.type)).map((a) => alertSignal(a, names.get(a.client_id)));
  const modeOf = (clientId: string, type: TypeKey) => effectiveMode(config.org, config.clients.get(clientId), type);
  const wants = (types: Iterable<TypeKey>) => [...types].some((t) => [...names.keys()].some((id) => modeOf(id, t) !== "OFF"));

  // detectores e relatório: a partir das 8h, sobre o dia anterior. Uma falha aqui não impede os demais avisos.
  let detection: Detection | null = null;
  let evaluatedSignature: string | null = null;
  if (hour >= REMINDER_HOUR && wants(TYPE_KEYS.filter((t) => DETECTOR_TYPES.has(t) || t === "DAILY_REPORT"))) {
    try {
      const signature = await changeSignature(db, organizationId, `${today}|${hour >= REPORT_WAIT_UNTIL}|${JSON.stringify([config.org, [...config.clients]])}|${names.size}`);
      if (evaluated.get(organizationId) !== signature) {
        const data = await loadMetricData(db, organizationId, now, DETECTION_DAYS);
        detection = detect(data, { yesterday: addDays(today, -1), firstSeenAt: `${today}T00:00:00.000Z`, org: config.org, clients: config.clients, names });
        signals.push(...detection.signals);
        await sendReports(db, organizationId, { data, config, names, modeOf, date: addDays(today, -1), hour, now, recipients, deliver });
        evaluatedSignature = signature;
      }
    } catch (error) {
      console.error("motor: desempenho e relatórios", error instanceof Error ? error.message : "erro");
    }
  }

  const actions = reconcile({
    signals, open, today, now, hour,
    modeOf,
    // sem avaliação nesta execução, o que os detectores abriram fica como está
    absent: (o) => (!DETECTOR_TYPES.has(o.type) ? "notify" : detection ? (detection.skipped.get(`${o.clientId}|${o.subject}`) ?? "notify") : "keep"),
    currentOf: (o) => detection?.current.get(`${o.clientId}|${o.type}|${o.subject}`),
    activatedAtOf: (clientId, type) => activatedAt(config.org, config.clients.get(clientId), type),
    clients: names,
    newId: () => crypto.randomUUID(),
  });

  const before = new Map(openRows.map((o) => [o.id, o]));
  const unchanged = (id: string, patch: Partial<OccurrenceRow>) => {
    const o = before.get(id);
    return Boolean(o) && now.getTime() - Date.parse(o.last_detected_at) < TOUCH_AFTER_MS
      && Object.entries(toColumns(patch)).every(([k, v]) => k === "last_detected_at" || o[k] === v);
  };
  const update = async (id: string, values: Record<string, unknown>) =>
    check(await db.from("notification_occurrences").update(values).eq("id", id).eq("organization_id", organizationId), "atualização de ocorrência");

  for (const a of actions) {
    if (a.op === "create") {
      const { error } = await db.from("notification_occurrences").insert({ ...toColumns(a.row), organization_id: organizationId });
      if (error?.code === "23505") continue; // outra execução abriu primeiro
      check({ data: null, error }, "nova ocorrência");
      if (!a.notify) continue;
      await deliver(db, organizationId, [a.notify], recipients, { redeliver: true });
      await update(a.row.id, { notified_at: now.toISOString(), last_notified_on: today });
    } else if (a.op === "update") {
      if (!a.notify && unchanged(a.id, a.patch)) continue;
      await update(a.id, toColumns(a.patch));
      if (!a.notify) continue;
      await deliver(db, organizationId, [a.notify], recipients, { redeliver: true });
      await update(a.id, toColumns(a.after ?? {}));
    } else {
      // avisa antes de marcar resolvida: se cair no meio, a próxima execução repete sem duplicar
      if (a.notify) await deliver(db, organizationId, [a.notify], recipients, { redeliver: true });
      await update(a.id, { resolved_at: now.toISOString() });
    }
  }
  // só depois de gravar e avisar: se algo falhar no meio, a próxima execução reavalia
  if (evaluatedSignature) evaluated.set(organizationId, evaluatedSignature);
}

/** alerta já gravado (saldo, verba, sincronização, performance) no formato do motor */
export function alertSignal(a: { client_id: string; type: string; context_key: string; severity: Signal["severity"]; message: string; first_seen_at: string }, clientName: string | undefined): Signal {
  const type = a.type as TypeKey;
  // saldo: "conta:faixa" é um só assunto por conta; mudar de faixa é escalada, não um problema novo
  const [subject, stage = ""] = type === "LOW_BALANCE" ? String(a.context_key).split(":") : [String(a.context_key)];
  return { clientId: a.client_id, type, subject, stage, severity: a.severity, firstSeenAt: a.first_seen_at,
    headline: alertHeadline(type, a.message, CATALOG[type].label), message: withoutClient(a.message, clientName) };
}

async function changeSignature(db: Db, organizationId: string, base: string): Promise<string> {
  const { data, error } = await db.from("ad_accounts").select("last_synced_at").eq("organization_id", organizationId)
    .not("last_synced_at", "is", null).order("last_synced_at", { ascending: false }).limit(1);
  if (error) throw new Error("motor: falha em sincronizações");
  return `${base}|${data?.[0]?.last_synced_at ?? ""}`;
}

/** um relatório por cliente e dia; o aviso usa a mesma chave, então repetir após uma queda não duplica push */
async function sendReports(db: Db, organizationId: string, ctx: {
  data: MetricData; config: IntelligenceConfig; names: Map<string, string>; modeOf: (clientId: string, type: TypeKey) => string;
  date: string; hour: number; now: Date; recipients: string[]; deliver: Deliver;
}): Promise<void> {
  const { data, date, names, now } = ctx;
  // cliente ativo de tráfego: campanha ativa ou investimento nos dias analisados
  const traffic = new Set([...data.groups.filter((g) => g.active || g.days.some((d) => d.spend > 0)).map((g) => g.clientId)]);
  const wanted = [...traffic].filter((id) => names.has(id) && ctx.modeOf(id, "DAILY_REPORT") !== "OFF");
  if (!wanted.length) return;
  const existing = await all<any>(() => db.from("client_daily_reports").select("id, client_id, simulated, push_body, notified_at")
    .eq("organization_id", organizationId).eq("report_date", date).order("id"), "relatórios");
  const done = new Map(existing.map((r) => [r.client_id, r]));
  const pending = wanted.filter((id) => !done.has(id)
    && (ctx.hour >= REPORT_WAIT_UNTIL || data.accounts.filter((a) => a.clientId === id).every((a) => a.fresh && !a.partialDates?.includes(date))));
  const positions = pending.length ? await loadPositions(db, organizationId, now).catch(() => []) : [];

  const send = async (clientId: string, body: string) => {
    await ctx.deliver(db, organizationId, [reportNotice(clientId, names.get(clientId)!, date, body)], ctx.recipients, { redeliver: true });
    check(await db.from("client_daily_reports").update({ notified_at: now.toISOString() }).eq("organization_id", organizationId).eq("client_id", clientId).eq("report_date", date), "relatório avisado");
  };

  for (const clientId of pending) {
    const report = buildReport({
      clientId, clientName: names.get(clientId)!, date, data, org: ctx.config.org, own: ctx.config.clients.get(clientId),
      balances: positions.filter((p) => p.clientId === clientId).map((p) => ({ accountName: p.accountName, currency: p.currency, available: p.available, autonomyDays: p.autonomyDays, verified: p.source === "VERIFIED" })),
    });
    const simulated = ctx.modeOf(clientId, "DAILY_REPORT") !== "ON";
    const { error } = await db.from("client_daily_reports").insert({ organization_id: organizationId, client_id: clientId, report_date: date, simulated, complete: report.complete, push_body: report.pushBody, internal_text: report.internalText, full_text: report.fullText });
    if (error?.code === "23505") continue;
    check({ data: null, error }, "novo relatório");
    if (!simulated) await send(clientId, report.pushBody);
  }
  for (const r of existing) if (!r.simulated && !r.notified_at && names.has(r.client_id) && ctx.modeOf(r.client_id, "DAILY_REPORT") === "ON") await send(r.client_id, r.push_body);
}
