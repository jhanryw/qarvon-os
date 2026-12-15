import { describe, expect, it } from "vitest";
import { derive, pct, ratio, type AcqRow } from "@/lib/public-forms/analytics";

const base: AcqRow = { key: "t", sessions: 6, identified: 4, completed: 3, incomplete_leads: 1, qualified: 2, disqualified: 1, abandoned: 2, in_progress: 1, schedule_clicks: 1,
  leads: 2, scheduled: 2, attended: 1, no_show: 1, cancelled: 0, rescheduled: 0, proposals_sent: 1, won: 1, mrr: "3000.00", sold: "36000.00", sold_n: 1, clients: [],
  spend: "1900.00", spend_mixed_currency: false, unmatched_campaign_sessions: 0 };

describe("derivações do dashboard de aquisição", () => {
  it("calcula custos sobre o gasto vinculado", () => {
    const d = derive(base);
    expect([d.cpl, d.costPerQualified, d.costPerScheduled, d.costPerAttended, d.cacMedia, d.avgTicket, d.mrr]).toEqual([475, 950, 950, 1900, 1900, 36000, 3000]);
    expect(d.completionRate).toBe(50);
    expect(d.qualificationRate).toBe(66.7);
  });
  it("indisponível nunca vira zero", () => {
    const d = derive({ ...base, spend: null, won: 0, mrr: null, sold: null, sold_n: 0, attended: 0 });
    expect([d.cpl, d.cacMedia, d.avgTicket, d.mrr, d.costPerAttended]).toEqual([null, null, null, null, null]);
    expect(d.spendNote).toMatch(/indisponível/);
    expect(ratio(100, 0)).toBeNull();
    expect(pct(0, 0)).toBeNull();
  });
  it("avisa gasto parcial e moeda mista", () => {
    expect(derive({ ...base, unmatched_campaign_sessions: 2 }).spendNote).toMatch(/parcial/);
    expect(derive({ ...base, spend: null, spend_mixed_currency: true }).spendNote).toMatch(/Moedas/);
  });
});

import { buildFormMetaEvent, formMetaEventId, formMetaEventsEnabled } from "@/lib/public-forms/meta-events";
import { evaluateAnswers } from "@/lib/public-forms/evaluate";
import { blankForm } from "@/lib/public-forms/template";
import { validateForPublish } from "@/lib/public-forms/publish-validation";
import type { FormEventPayload } from "@/lib/public-forms/sink";

describe("eventos Meta (preparação)", () => {
  it("desativado por padrão, id determinístico e sem dados pessoais", () => {
    expect(formMetaEventsEnabled(undefined)).toBe(false);
    expect(formMetaEventsEnabled("true")).toBe(true);
    const e = buildFormMetaEvent("SCHEDULED", "sess-1", new Date("2026-12-10T10:00:00Z"));
    expect(e).toEqual({ event_name: "Schedule", event_id: "forms:scheduled:sess-1", event_time: Math.floor(Date.parse("2026-12-10T10:00:00Z") / 1000), action_source: "website", custom_data: {} });
    expect(formMetaEventId("QUALIFIED", "a")).toBe(formMetaEventId("QUALIFIED", "a"));
    expect(JSON.stringify(e)).not.toMatch(/phone|email|revenue|nome/i);
  });
});

describe("perguntas opcionais", () => {
  const cfg = blankForm("opt", "Opt");
  cfg.questions.push({ id: "q_extra", type: "text", question: "Extra", minLength: 2, maxLength: 50, optional: true });
  const pay = (custom?: Record<string, string>) => ({ answers: { name: "Ana Teste", whatsapp: { country: "BR", country_code: "55", national_number: "11987654321", e164: "+5511987654321", display: "x" }, ...(custom ? { custom } : {}) } }) as unknown as FormEventPayload;
  it("pular a última opcional conclui; sem marcador permanece pendente", () => {
    expect(evaluateAnswers(cfg, pay({ q_extra: "" })).status).toBe("qualified");
    expect(evaluateAnswers(cfg, pay()).status).toBe("pending");
    expect(evaluateAnswers(cfg, pay({ q_extra: "Recife" })).status).toBe("qualified");
  });
  it("nome e WhatsApp não podem ser opcionais na publicação", () => {
    const bad = blankForm("opt2", "Opt2"); bad.questions[0].optional = true;
    expect(validateForPublish(bad, []).ok).toBe(false);
    expect(validateForPublish(cfg, []).ok).toBe(true);
  });
});
