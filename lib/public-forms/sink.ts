// Destino dos eventos de progresso dos formulários públicos: persistência
// nativa (Supabase) + CRM. Nunca chama n8n, Sheets, Meta ou Cal.com.
import type { z } from "zod";
import type { webhookPayloadSchema } from "@/lib/public-forms/validation/webhookPayload";
import { resolveFormVersion, type RpcClient } from "@/lib/public-forms/repository";
import { evaluateAnswers, eventContentHash } from "@/lib/public-forms/evaluate";

export type FormEventPayload = z.infer<typeof webhookPayloadSchema>;
export interface SinkResult { leadId: string | null; duplicate: boolean; qualification?: "pending" | "qualified" | "disqualified" }
export interface FormEventSink {
  accept(payload: FormEventPayload): Promise<SinkResult>;
}

/** Formulário/versão inexistente ou não publicado: não adianta tentar de novo. */
export class FormNotAvailableError extends Error {}
/** Falha de persistência: o chamador devolve erro e o navegador reenvia. */
export class FormPersistenceError extends Error {}

function clampPast(iso: string | null | undefined, now: number): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(Math.min(t, now)).toISOString() : null;
}

async function recordFailure(client: RpcClient, slug: string, reason: string): Promise<void> {
  // sem dados pessoais: só slug e código; nunca lança
  try { await client.rpc("record_form_ingest_failure", { p_slug: slug, p_reason: reason }); } catch { /* observabilidade não bloqueia */ }
}

export function createSupabaseSink(client: RpcClient, now: () => number = Date.now): FormEventSink {
  return {
    async accept(payload) {
      let resolved;
      try {
        resolved = await resolveFormVersion(payload.form.slug, payload.session_id, payload.form.version, client);
      } catch {
        await recordFailure(client, payload.form.slug, "lookup_error");
        throw new FormPersistenceError("lookup");
      }
      if (!resolved) {
        // slug/versão não resolvidos (ex.: rótulo de versão divergente): antes era silencioso
        await recordFailure(client, payload.form.slug, "version_not_resolved");
        throw new FormNotAvailableError();
      }

      const ev = evaluateAnswers(resolved.config, payload);
      const t = now();
      const answers = {
        ...ev.answers,
        name: ev.answers.name ?? null,
        instagram_username: ev.answers.instagram ?? null,
        whatsapp_e164: ev.whatsappE164,
      };
      const event = {
        event_id: payload.event_id,
        content_hash: eventContentHash(ev, payload.event_type),
        event_type: payload.event_type,
        qualification_status: ev.status,
        client_qualification_status: payload.qualification.status,
        status_mismatch: payload.qualification.status !== ev.status,
        disqualification_reason: ev.reason,
        step_index: ev.stepIndex,
        last_completed_step_id: ev.lastCompletedStepId,
        client_updated_at: clampPast(payload.metadata.updated_at, t),
        started_at: clampPast(payload.metadata.started_at, t),
        answers,
        attribution: Object.fromEntries(
          Object.entries({ ...payload.attribution, form_page_url: payload.form.page_url }).filter(([, v]) => v),
        ),
      };
      const { data, error } = await client.rpc("ingest_form_event", {
        p_version_id: resolved.versionId,
        p_session_key: payload.session_id,
        p_event: event,
      });
      if (error || !data) {
        // sem dados pessoais: só código
        await recordFailure(client, payload.form.slug, "ingest_rpc_error");
        throw new FormPersistenceError("ingest");
      }
      const privacy = resolved.config.privacy;
      if (payload.consent && privacy && payload.consent.notice_version === privacy.noticeVersion) {
        const { error: consentError } = await client.rpc("record_form_consent", {
          p_version_id: resolved.versionId, p_session_key: payload.session_id,
          p_notice_version: payload.consent.notice_version, p_promotional: privacy.promotionalOption && payload.consent.promotional,
        });
        if (consentError) throw new FormPersistenceError("consent");
      }
      const r = data as { lead_id: string | null; duplicate: boolean };
      return { leadId: r.lead_id, duplicate: r.duplicate, qualification: ev.status as SinkResult["qualification"] };
    },
  };
}

export async function getFormEventSink(): Promise<FormEventSink> {
  // import dinâmico: service role e "server-only" ficam fora dos testes que injetam sink
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return createSupabaseSink(createAdminClient() as unknown as RpcClient);
}
