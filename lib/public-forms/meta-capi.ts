import { createAdminClient } from "@/lib/supabase/admin";
import { sendMetaEvent } from "@/lib/integrations/meta/capi";
import { formMetaEventId, formMetaEventsEnabled, FORM_META_MILESTONES } from "@/lib/public-forms/meta-events";

// Envio server-side (CAPI) dos marcos de formulário. Regras:
//  - desligado por padrão: exige FORMS_META_EVENTS_ENABLED=true E o evento marcado no formulário;
//  - isolamento: só envia se o Pixel do formulário for o MESMO da integração Meta da organização
//    (o token pertence àquele pixel) — formulário de outro dono nunca usa o token da Qarvon;
//  - deduplicação: event_id determinístico igual ao do navegador + form_meta_events(org, event_id);
//  - nunca lança e nunca bloqueia o fluxo do lead; sem respostas/qualificação detalhada no payload.
export type FormMilestone = "IDENTIFIED" | "QUALIFIED" | "SCHEDULED";
const CONFIG_KEY = { IDENTIFIED: "lead", QUALIFIED: "qualified", SCHEDULED: "schedule" } as const;

type Row = Record<string, unknown>;
interface Db {
  from(t: string): Chain;
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}
interface Chain extends PromiseLike<{ data: unknown; error: { message?: string } | null }> {
  select(c?: string): Chain; eq(c: string, v: unknown): Chain; order(c: string, o: { ascending: boolean }): Chain; limit(n: number): Chain;
  maybeSingle(): PromiseLike<{ data: Row | null; error: unknown }>;
  insert(v: Row): Chain; update(v: Row): Chain;
}

export type FormMetaDispatchResult = "disabled" | "no-session" | "event-off" | "pixel-mismatch" | "no-integration" | "already-sent" | "max-attempts" | "sent" | "failed";

/** Teto de tentativas por evento: depois disso o marco fica FAILED para análise manual (não martela a Meta). */
export const FORM_META_MAX_ATTEMPTS = 5;

export async function dispatchFormMetaEvent(params: { leadId: string; milestone: FormMilestone; now?: Date }): Promise<FormMetaDispatchResult> {
  if (!formMetaEventsEnabled()) return "disabled";
  try {
    const db = createAdminClient() as unknown as Db;
    const { data: session } = await db.from("form_sessions").select("organization_id, session_key, form_version_id, attribution_last").eq("lead_id", params.leadId).order("started_at", { ascending: false }).limit(1).maybeSingle();
    if (!session) return "no-session";
    const organizationId = String(session.organization_id);
    const { data: version } = await db.from("public_form_versions").select("config").eq("id", session.form_version_id).maybeSingle();
    const tracking = ((version?.config as Row | undefined)?.tracking ?? null) as { metaPixelId?: string; capiEvents?: Record<string, boolean> } | null;
    if (!tracking?.metaPixelId || tracking.capiEvents?.[CONFIG_KEY[params.milestone]] !== true) return "event-off";

    const { data: integration } = await db.from("meta_integrations").select("pixel_id, active").eq("organization_id", organizationId).maybeSingle();
    if (!integration?.active || !integration.pixel_id) return "no-integration";
    if (String(integration.pixel_id).trim() !== tracking.metaPixelId.trim()) return "pixel-mismatch";

    const eventId = formMetaEventId(params.milestone, String(session.session_key));
    const { data: existing } = await db.from("form_meta_events").select("id, status, attempts").eq("organization_id", organizationId).eq("event_id", eventId).maybeSingle();
    if (existing?.status === "SENT") return "already-sent";
    if (existing && Number(existing.attempts ?? 0) >= FORM_META_MAX_ATTEMPTS) return "max-attempts";
    let rowId = existing?.id as string | undefined;
    const attempts = Number(existing?.attempts ?? 0);
    if (!rowId) {
      const ins = await db.from("form_meta_events").insert({ organization_id: organizationId, event_id: eventId, milestone: params.milestone, lead_id: params.leadId }).select("id").maybeSingle();
      rowId = ins.data?.id as string | undefined;
      if (!rowId) return "already-sent"; // corrida: outra requisição inseriu primeiro
    }

    const key = process.env.META_TOKEN_ENCRYPTION_KEY;
    const { data: token, error: tokenError } = key ? await db.rpc("get_meta_access_token", { p_organization_id: organizationId, p_encryption_key: key }) : { data: null, error: { message: "META_TOKEN_ENCRYPTION_KEY ausente" } };
    if (tokenError || !token) {
      await db.from("form_meta_events").update({ status: "FAILED", attempts: attempts + 1, last_error: (tokenError?.message ?? "Token da Meta não configurado.").slice(0, 500) }).eq("id", rowId);
      return "failed";
    }

    const { data: lead } = await db.from("leads").select("whatsapp_normalized, email").eq("id", params.leadId).maybeSingle();
    const attribution = (session.attribution_last ?? {}) as Record<string, string | undefined>;
    const result = await sendMetaEvent({
      pixelId: tracking.metaPixelId, accessToken: String(token), eventName: FORM_META_MILESTONES[params.milestone].eventName, eventId,
      eventTime: Math.floor((params.now ?? new Date()).getTime() / 1000), customData: {},
      phoneE164: (lead?.whatsapp_normalized as string | null) ?? null, email: (lead?.email as string | null) ?? null,
      fbc: attribution.fbc ?? null, fbp: attribution.fbp ?? null,
    });
    if (result.ok) {
      await db.from("form_meta_events").update({ status: "SENT", attempts: attempts + 1, sent_at: new Date().toISOString(), last_error: null }).eq("id", rowId);
      return "sent";
    }
    await db.from("form_meta_events").update({ status: "FAILED", attempts: attempts + 1, last_error: result.error.slice(0, 500) }).eq("id", rowId);
    return "failed";
  } catch (error) {
    console.error("dispatchFormMetaEvent falhou", error instanceof Error ? error.message : "erro");
    return "failed";
  }
}

/** Reenvia marcos FAILED (≤ 5 tentativas). Idempotente: o event_id é determinístico e SENT nunca reenvia. */
export async function retryFailedFormMetaEvents(limit = 50): Promise<{ organizationId: string; processed: number }[]> {
  if (!formMetaEventsEnabled()) return [];
  const db = createAdminClient() as unknown as Db;
  const { data } = await (db.from("form_meta_events").select("organization_id, lead_id, milestone, attempts").eq("status", "FAILED").limit(limit * 4) as unknown as PromiseLike<{ data: Row[] | null }>);
  const rows = (data ?? []).filter((r) => Number(r.attempts) < FORM_META_MAX_ATTEMPTS && r.lead_id).slice(0, limit);
  const perOrg = new Map<string, number>();
  for (const r of rows) {
    await dispatchFormMetaEvent({ leadId: String(r.lead_id), milestone: r.milestone as FormMilestone });
    perOrg.set(String(r.organization_id), (perOrg.get(String(r.organization_id)) ?? 0) + 1);
  }
  return [...perOrg].map(([organizationId, processed]) => ({ organizationId, processed }));
}
