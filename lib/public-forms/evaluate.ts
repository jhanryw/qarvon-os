import { createHash } from "node:crypto";
import type { FormConfig } from "@/lib/public-forms/forms";
import type { FormEventPayload } from "@/lib/public-forms/sink";
import { normalizePhone } from "@/lib/public-forms/validation/phone";
import { normalizeInstagram } from "@/lib/public-forms/validation/instagram";

// Reavalia no servidor, com a configuração da VERSÃO da sessão, o que o
// navegador declarou. O status de qualificação do navegador nunca é autoridade.
export interface Evaluation {
  status: "pending" | "qualified" | "disqualified";
  reason: string | null;
  stepIndex: number;
  lastCompletedStepId: string | null;
  answers: Record<string, string | null>;
  whatsappE164: string | null;
}

export function evaluateAnswers(config: FormConfig, payload: FormEventPayload): Evaluation {
  const given = payload.answers as Record<string, unknown>;
  const answers: Record<string, string | null> = {};
  let whatsappE164: string | null = null;
  let last: string | null = null;
  let status: Evaluation["status"] = "pending";
  let reason: string | null = null;
  let stepIndex = 0;

  for (let i = 0; i < config.questions.length; i++) {
    const q = config.questions[i];
    const v = given[q.id] || (given.custom as Record<string, unknown> | undefined)?.[q.id] || given[q.id];
    stepIndex = i;
    const skipped = !!q.optional && (v === "" || (given.custom as Record<string, unknown> | undefined)?.[q.id] === "");
    if (!skipped && (v === undefined || v === null)) break;

    if (skipped) {
      answers[q.id] = null; // pulada: conta como respondida para avançar, sem valor
    } else if (q.type === "text") {
      const s = typeof v === "string" ? v.trim() : "";
      if (s.length < q.minLength || s.length > q.maxLength) break;
      answers[q.id] = s;
    } else if (q.type === "instagram") {
      const ig = typeof v === "object" ? normalizeInstagram((v as { raw?: string }).raw ?? "") : null;
      if (!ig) break;
      answers[q.id] = ig.username;
    } else if (q.type === "phone") {
      const p = v as { national_number?: string; country?: string; e164?: string };
      const n = p.national_number && p.country ? normalizePhone(p.national_number, p.country) : null;
      if (!n || n.e164 !== p.e164) break;
      answers[q.id] = n.e164;
      whatsappE164 = n.e164;
    } else {
      const opt = q.options.find((o) => o.value === v);
      if (!opt) break;
      answers[q.id] = opt.value;
      if (opt.disqualifies) {
        status = "disqualified";
        reason = opt.disqualificationReason ?? "disqualified";
        last = q.id;
        break;
      }
    }
    last = q.id;
    if (i === config.questions.length - 1) {
      status = "qualified";
      stepIndex = config.questions.length;
    }
  }
  return { status, reason, stepIndex, lastCompletedStepId: last, answers, whatsappE164 };
}

// Reenvio idêntico => mesmo hash (deduplica). Resposta corrigida => hash novo.
export function eventContentHash(ev: Evaluation, eventType: string): string {
  return createHash("sha256").update(JSON.stringify([eventType, ev.status, ev.reason, ev.stepIndex, ev.answers])).digest("hex");
}
