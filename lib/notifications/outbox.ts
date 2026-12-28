// Transforma as intenções gravadas pelos gatilhos (lead novo, reunião) em avisos e envia a fila de push.
// Seguro para rodar em paralelo: aviso e entrega são únicos e cada envio é reservado atomicamente.
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { fromAddedLead, fromBooking, fromLead, fromReturningLead, meetingWhen, type Candidate } from "@/lib/notifications/engine";
import { createNotifications, dispatch, RECIPIENT_ROLES } from "@/lib/notifications/job";
import { runIntelligence } from "@/lib/intelligence/run";
import { sendPush } from "@/lib/notifications/push";
import type { Db } from "@/lib/performance/load";

const MAX_ATTEMPTS = 5;
const EXPIRES_HOURS = 24; // aviso de captação velho não é enviado

/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas fora de types/database.ts */
const check = <T,>({ data, error }: { data: T; error: unknown }, what: string): T => {
  if (error) throw new Error(`avisos: falha em ${what}`);
  return data;
};

/** null = o registro de origem não existe mais: nada a avisar */
async function candidate(db: Db, row: any, timezone: string, now: Date): Promise<Candidate | null> {
  const org = row.organization_id;
  if (row.kind === "LEAD_ADDED") {
    const lead = check<any>(await db.from("leads").select("id, name, lead_sources(name)").eq("organization_id", org).eq("id", row.ref_id).maybeSingle(), "lead");
    return lead ? fromAddedLead({ leadId: lead.id, name: lead.name, sourceName: lead.lead_sources?.name ?? null, dedupeKey: row.dedupe_key }) : null;
  }
  if (row.kind === "LEAD_CREATED" || row.kind === "LEAD_RETURNED") {
    const s = check<any>(await db.from("form_sessions").select("lead_id, form_id, contact_name, qualification_status").eq("organization_id", org).eq("id", row.ref_id).maybeSingle(), "sessão");
    if (!s?.lead_id) return null;
    const [lead, form] = await Promise.all([
      db.from("leads").select("id, name").eq("organization_id", org).eq("id", s.lead_id).maybeSingle(),
      db.from("public_forms").select("name").eq("organization_id", org).eq("id", s.form_id).maybeSingle(),
    ]);
    if (!check<any>(lead, "lead")) return null;
    const data = { leadId: s.lead_id, name: s.contact_name ?? lead.data.name, formName: check<any>(form, "formulário")?.name ?? "Formulário" };
    return row.kind === "LEAD_RETURNED" ? fromReturningLead({ ...data, dedupeKey: row.dedupe_key }) : fromLead({ ...data, qualification: s.qualification_status });
  }
  const b = check<any>(await db.from("public_bookings").select("id, appointments(starts_at), booking_types(name, timezone)").eq("organization_id", org).eq("id", row.ref_id).maybeSingle(), "reserva");
  if (!b?.appointments) return null;
  return fromBooking({
    kind: row.kind, bookingId: b.id, typeName: b.booking_types?.name ?? "Reunião", dedupeKey: row.dedupe_key,
    when: meetingWhen(b.appointments.starts_at, b.booking_types?.timezone ?? timezone, now),
  });
}

export async function processOutbox(db: Db, timezones: Map<string, string>, now: Date = new Date()): Promise<number> {
  const rows = check<any[]>(await db.from("notification_outbox").select("id, organization_id, kind, ref_id, dedupe_key, created_at, attempts")
    .is("processed_at", null).lt("attempts", MAX_ATTEMPTS).order("created_at").limit(50), "fila de avisos");
  let processed = 0;
  for (const row of rows) {
    try {
      const expired = now.getTime() - new Date(row.created_at).getTime() > EXPIRES_HOURS * 3_600_000;
      const c = expired ? null : await candidate(db, row, timezones.get(row.organization_id) ?? DEFAULT_TIMEZONE, now);
      if (c) {
        const profiles = check<any[]>(await db.from("profiles").select("id").eq("organization_id", row.organization_id).eq("active", true).in("role", RECIPIENT_ROLES), "destinatários");
        await createNotifications(db, row.organization_id, [c], profiles.map((p) => p.id), { redeliver: true });
      }
      check(await db.from("notification_outbox").update({ processed_at: now.toISOString(), last_error: null }).eq("id", row.id), "conclusão do aviso");
      processed += 1;
    } catch (error) {
      console.error("avisos:", error instanceof Error ? error.message : "erro");
      await db.from("notification_outbox").update({ attempts: row.attempts + 1, last_error: (error instanceof Error ? error.message : "erro").slice(0, 200) }).eq("id", row.id);
    }
  }
  return processed;
}

export async function runPushQueue(now: Date = new Date(), send = sendPush): Promise<void> {
  const db = createAdminClient() as Db;
  const organizations = check<Array<{ id: string; timezone: string | null }>>(await db.from("organizations").select("id, timezone"), "organizações");
  const timezones = new Map(organizations.map((o) => [o.id, o.timezone ?? DEFAULT_TIMEZONE]));
  await processOutbox(db, timezones, now);
  for (const [id, timezone] of timezones) {
    // falha do motor não pode impedir o envio do que já está na fila
    await runIntelligence(db, id, timezone, now, createNotifications).catch((e) => console.error("motor:", e instanceof Error ? e.message : "erro"));
    await dispatch(db, id, timezone, now, send);
  }
}
