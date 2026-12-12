import { describe, expect, it } from "vitest";
import {
  conversationStatsForUnits,
  describeResult,
  resolveAdSetResult,
  summarizeResults,
  type ResultUnit,
} from "@/lib/meta-marketing/results";

const cls = (o: Partial<Parameters<typeof resolveAdSetResult>[0]>) =>
  resolveAdSetResult({ optimizationGoal: null, destinationType: null, promotedCustomEvent: null, campaignObjective: null, ...o });

describe("mapeamento meta de desempenho → resultado", () => {
  it("CONVERSATIONS, LEAD_GENERATION e conversões por evento promovido", () => {
    expect(cls({ optimizationGoal: "CONVERSATIONS" })).toEqual({ status: "MAPPED", kind: "CONVERSATIONS" });
    expect(cls({ optimizationGoal: "LEAD_GENERATION" })).toEqual({ status: "MAPPED", kind: "LEADS" });
    expect(cls({ optimizationGoal: "OFFSITE_CONVERSIONS", promotedCustomEvent: "PURCHASE" })).toEqual({ status: "MAPPED", kind: "PURCHASES" });
    expect(cls({ optimizationGoal: "OFFSITE_CONVERSIONS", promotedCustomEvent: "LEAD" })).toEqual({ status: "MAPPED", kind: "LEADS" });
  });
  it("destino WhatsApp com meta de cliques NÃO é conversa (classificação só por destino é incorreta)", () => {
    expect(cls({ optimizationGoal: "LINK_CLICKS", destinationType: "WHATSAPP" })).toEqual({ status: "UNSUPPORTED", goal: "LINK_CLICKS" });
    expect(cls({ optimizationGoal: "LANDING_PAGE_VIEWS", destinationType: "WHATSAPP" }).status).toBe("UNSUPPORTED");
  });
  it("conversão sem evento identificável não vira compra (sem fallback)", () => {
    expect(cls({ optimizationGoal: "OFFSITE_CONVERSIONS" })).toEqual({ status: "UNSUPPORTED", goal: "OFFSITE_CONVERSIONS" });
    expect(cls({ optimizationGoal: "REACH" }).status).toBe("UNSUPPORTED");
  });
  it("sem meta sincronizada: desconhecido, exceto objetivo legado MESSAGES", () => {
    expect(cls({})).toEqual({ status: "UNKNOWN" });
    expect(cls({ campaignObjective: "OUTCOME_SALES" })).toEqual({ status: "UNKNOWN" });
    expect(cls({ campaignObjective: "MESSAGES" })).toEqual({ status: "MAPPED", kind: "CONVERSATIONS" });
  });
});

const unit = (kind: "CONVERSATIONS" | "LEADS" | "PURCHASES", spend: number, n: number | null): ResultUnit => ({
  resolution: { status: "MAPPED", kind },
  metrics: {
    spend,
    conversationsStarted: kind === "CONVERSATIONS" ? n : null,
    leads: kind === "LEADS" ? n : null,
    purchases: kind === "PURCHASES" ? n : null,
  },
});

describe("resultados de naturezas distintas", () => {
  it("nunca soma tipos diferentes: um grupo por tipo, custo de cada um separado", () => {
    const s = summarizeResults([unit("CONVERSATIONS", 600, 150), unit("LEADS", 200, 10), unit("LEADS", 100, 5)]);
    expect(s.groups.map((g) => [g.kind, g.results, g.costPerResult])).toEqual([
      ["CONVERSATIONS", 150, 4],
      ["LEADS", 15, 20],
    ]);
  });
  it("campanha com metas distintas => MIXED; homogênea => resultado nomeado; custos por meta", () => {
    expect(describeResult([unit("CONVERSATIONS", 10, 2), unit("PURCHASES", 10, 1)])).toEqual({ state: "MIXED" });
    expect(describeResult([unit("PURCHASES", 100, 4)])).toMatchObject({ state: "OK", label: "Compras", count: 4, cost: 25 });
    expect(describeResult([unit("CONVERSATIONS", 10, 2), { resolution: { status: "UNSUPPORTED", goal: "REACH" }, metrics: { spend: 5, conversationsStarted: null, leads: null, purchases: null } }])).toEqual({ state: "MIXED" });
  });
  it("meta não suportada: sinalizada, sem custo inventado", () => {
    const u: ResultUnit = { resolution: { status: "UNSUPPORTED", goal: "LINK_CLICKS" }, metrics: { spend: 50, conversationsStarted: 9, leads: 9, purchases: 9 } };
    expect(describeResult([u])).toEqual({ state: "UNSUPPORTED", goal: "LINK_CLICKS" });
    const s = summarizeResults([u]);
    expect(s.groups).toEqual([]);
    expect(s.unsupported).toEqual({ count: 1, spend: 50, goals: ["LINK_CLICKS"] });
  });
  it("conversas da campanha vêm só dos conjuntos elegíveis", () => {
    expect(conversationStatsForUnits([unit("CONVERSATIONS", 600, 150), unit("PURCHASES", 400, 8)])).toEqual({ spend: 600, conversations: 150 });
    expect(conversationStatsForUnits([unit("PURCHASES", 400, 8)])).toBeNull();
  });
  it("zero confirmado vs indisponível no resultado da linha", () => {
    expect(describeResult([unit("LEADS", 100, 0)])).toMatchObject({ state: "OK", count: 0, cost: null });
    expect(describeResult([unit("LEADS", 100, null)])).toMatchObject({ state: "OK", count: null, cost: null, partial: true });
  });
});
