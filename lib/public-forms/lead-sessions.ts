"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/require-permission";

export interface LeadFormSession {
  id: string;
  formName: string | null;
  formSlug: string | null;
  versionLabel: string | null;
  qualification: "pending" | "qualified" | "disqualified";
  disqualificationReason: string | null;
  answers: Record<string, string | null>;
  attribution: Record<string, string> | null;
  firstAttribution: Record<string, string> | null;
  startedAt: string;
  lastActivityAt: string;
  calendarRedirectAt: string | null;
  events: Array<{ type: string; status: string; applied: boolean; at: string }>;
}

// Leitura via sessão do usuário: a RLS de form_sessions/form_events limita a
// organização e a ADMIN/SALES. Nada disto é exposto a visitantes.
export async function listLeadFormSessionsAction(leadId: string): Promise<{ status: "success" | "error"; sessions?: LeadFormSession[] }> {
  try {
    await requirePermission("crm");
    const id = z.string().uuid().parse(leadId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
    const db = (await createClient()) as any;
    const { data: sessions, error } = await db
      .from("form_sessions")
      .select("id, form_id, form_version_id, qualification_status, disqualification_reason, answers, attribution_first, attribution_last, started_at, last_activity_at, calendar_redirect_at")
      .eq("lead_id", id)
      .order("started_at", { ascending: false });
    if (error) return { status: "error" };
    const rows = (sessions ?? []) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const ids = rows.map((r) => r.id);
    const { data: events } = ids.length
      ? await db.from("form_events").select("session_id, event_type, qualification_status, applied, received_at").in("session_id", ids).order("received_at")
      : { data: [] };
    const { data: catalog } = ids.length
      ? await db.from("form_catalog").select("id, slug, name, version_id, version_label")
      : { data: [] };
    const cat = (catalog ?? []) as Array<{ id: string; slug: string; name: string; version_id: string; version_label: string }>;
    return {
      status: "success",
      sessions: rows.map((r) => {
        const c = cat.find((x) => x.id === r.form_id && x.version_id === r.form_version_id);
        return {
          id: r.id, formName: c?.name ?? null, formSlug: c?.slug ?? null, versionLabel: c?.version_label ?? null,
          qualification: r.qualification_status, disqualificationReason: r.disqualification_reason,
          answers: r.answers ?? {}, attribution: r.attribution_last, firstAttribution: r.attribution_first,
          startedAt: r.started_at, lastActivityAt: r.last_activity_at, calendarRedirectAt: r.calendar_redirect_at,
          events: ((events ?? []) as Array<Record<string, any>>) // eslint-disable-line @typescript-eslint/no-explicit-any
            .filter((e) => e.session_id === r.id)
            .map((e) => ({ type: e.event_type, status: e.qualification_status, applied: e.applied, at: e.received_at })),
        };
      }),
    };
  } catch {
    return { status: "error" };
  }
}
