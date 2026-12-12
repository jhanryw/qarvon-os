import { describe, expect, it } from "vitest";
import { compareConversationPeriods, consolidateConversations, costPerConversation } from "@/lib/meta-marketing/conversations";
import type { ResultUnit } from "@/lib/meta-marketing/results";
import { normalizeAdSet, normalizeInsightRow } from "@/lib/meta-marketing/normalize";
import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";

const CONV = "onsite_conversion.messaging_conversation_started_7d";
const base = { date_start: "2026-12-01", date_stop: "2026-12-01", account_currency: "BRL" };

describe("extração de conversas iniciadas", () => {
  it("lê o action_type correto e converte string em número", () => {
    const row = normalizeInsightRow({ ...base, spend: "1500.00", actions: [{ action_type: CONV, value: "342" }] });
    expect(row.spend).toBe(1500);
    expect(row.conversationsStarted).toBe(342);
  });

  it("não confunde com outros eventos nem soma action_types", () => {
    const row = normalizeInsightRow({
      ...base,
      spend: "10",
      actions: [
        { action_type: "link_click", value: "90" },
        { action_type: "lead", value: "7" },
        { action_type: "onsite_conversion.messaging_first_reply", value: "50" },
        { action_type: CONV, value: "12" },
      ],
    });
    expect(row.conversationsStarted).toBe(12);
  });

  it("actions presente sem o evento = zero confirmado; actions ausente = null", () => {
    expect(normalizeInsightRow({ ...base, actions: [{ action_type: "link_click", value: "3" }] }).conversationsStarted).toBe(0);
    expect(normalizeInsightRow({ ...base, spend: "5" }).conversationsStarted).toBeNull();
  });

  it("normaliza meta de desempenho e destino do conjunto", () => {
    const adSet = normalizeAdSet({
      id: "1", name: "x", campaign_id: "9", effective_status: "ACTIVE",
      optimization_goal: "CONVERSATIONS", destination_type: "WHATSAPP",
    });
    expect(adSet.optimizationGoal).toBe("CONVERSATIONS");
    expect(adSet.destinationType).toBe("WHATSAPP");
    expect(normalizeAdSet({ id: "1", name: "x", campaign_id: "9", effective_status: "ACTIVE" }).optimizationGoal).toBeNull();
  });
});

describe("costPerConversation", () => {
  it("calcula investimento / conversas (fallback do custo da API: 1500/342)", () => {
    expect(costPerConversation(1500, 342)).toBeCloseTo(4.385965, 6);
  });
  it("zero, ausente ou inválido => null (nunca 0, NaN ou Infinity)", () => {
    expect(costPerConversation(100, 0)).toBeNull();
    expect(costPerConversation(100, null)).toBeNull();
    expect(costPerConversation(Number.NaN, 5)).toBeNull();
    expect(costPerConversation(100, Number.POSITIVE_INFINITY)).toBeNull();
  });
  it("derivado não afeta o custo por resultado (compras)", () => {
    const d = computeDerivedMetrics({
      spend: 100, impressions: null, clicks: null, leads: null, conversationsStarted: 20,
      purchases: null, conversionValue: null, addToCart: null,
    });
    expect(d.cpConversation).toBe(5);
    expect(d.cpa).toBeNull();
  });
});


const conv = (spend: number, conversations: number | null): ResultUnit => ({
  resolution: { status: "MAPPED", kind: "CONVERSATIONS" },
  metrics: { spend, conversationsStarted: conversations, leads: null, purchases: null },
});
const site = (spend: number): ResultUnit => ({
  resolution: { status: "UNSUPPORTED", goal: "LANDING_PAGE_VIEWS" },
  metrics: { spend, conversationsStarted: null, leads: null, purchases: null },
});

describe("consolidação ponderada por conjunto", () => {
  it("exemplo do briefing: (100+900)/(20+100) = 8,33 — não a média 7,00", () => {
    const r = consolidateConversations([conv(100, 20), conv(900, 100)]);
    expect(r.spendConsidered).toBe(1000);
    expect(r.results).toBe(120);
    expect(r.costPerResult).toBeCloseTo(8.3333, 4);
  });
  it("campanha heterogênea: WhatsApp R$600/150 + site R$400 => R$4,00, não R$6,67", () => {
    const r = consolidateConversations([conv(600, 150), site(400)]);
    expect(r.costPerResult).toBe(4);
    expect(r.spendConsidered).toBe(600);
  });
  it("zero confirmado entra no investimento", () => {
    const r = consolidateConversations([conv(100, 20), conv(100, 0)]);
    expect(r.spendConsidered).toBe(200);
    expect(r.costPerResult).toBe(10);
    expect(r.partial).toBe(false);
  });
  it("indisponível ≠ zero: fora do consolidado, com cobertura parcial explícita", () => {
    const r = consolidateConversations([conv(100, 20), conv(300, null), conv(0, null)]);
    expect(r.costPerResult).toBe(5);
    expect(r.eligibleCount).toBe(2); // o sem entrega (spend 0, sem dado) não conta
    expect(r.withDataCount).toBe(1);
    expect(r.unavailableCount).toBe(1);
    expect(r.spendExcluded).toBe(300);
    expect(r.partial).toBe(true);
  });
  it("tudo zero ou vazio => custo null ('—')", () => {
    expect(consolidateConversations([conv(50, 0)]).costPerResult).toBeNull();
    expect(consolidateConversations([]).costPerResult).toBeNull();
    expect(consolidateConversations([site(10)]).eligibleCount).toBe(0);
  });
});

describe("comparação entre períodos", () => {
  it("variação = (atual − anterior) ÷ anterior × 100; custo menor = queda negativa", () => {
    const cur = consolidateConversations([conv(1000, 250)]); // 4,00
    const prev = consolidateConversations([conv(1000, 200)]); // 5,00
    const c = compareConversationPeriods(cur, prev);
    expect(c.conversationsChange).toBeCloseTo(25, 6);
    expect(c.costChange).toBeCloseTo(-20, 6);
    expect(c.notes).toEqual([]);
  });
  it("anterior sem conversas / sem dados / sem conjuntos => sem variação e com nota", () => {
    const cur = consolidateConversations([conv(100, 10)]);
    const zero = compareConversationPeriods(cur, consolidateConversations([conv(100, 0)]));
    expect(zero.conversationsChange).toBeNull();
    expect(zero.costChange).toBeNull();
    expect(zero.notes[0]).toMatch(/sem conversas/);
    expect(compareConversationPeriods(cur, consolidateConversations([conv(100, null)])).notes[0]).toMatch(/sem dados/);
    expect(compareConversationPeriods(cur, consolidateConversations([])).notes[0]).toMatch(/Sem conjuntos/);
  });
  it("cobertura parcial em qualquer período é sinalizada", () => {
    const cur = consolidateConversations([conv(100, 10), conv(50, null)]);
    const prev = consolidateConversations([conv(100, 5)]);
    expect(compareConversationPeriods(cur, prev).notes.join(" ")).toMatch(/parcial/);
  });
});
