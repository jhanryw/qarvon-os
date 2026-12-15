import { describe, expect, it } from "vitest";
import { candidatesFromRow } from "@/lib/growth/os-import";
import { checkCompatibility } from "@/lib/growth/compat";
import type { AcqRow } from "@/lib/public-forms/analytics";

const row: AcqRow = { key: "t", sessions: 300, identified: 100, completed: 150, incomplete_leads: 10, qualified: 40, disqualified: 20, abandoned: 50, in_progress: 5, schedule_clicks: 30,
  leads: 40, scheduled: 32, attended: 24, no_show: 8, cancelled: 2, rescheduled: 1, proposals_sent: 12, won: 6, mrr: "9000.00", sold: "60000.00", sold_n: 6, clients: [],
  spend: "2500.00", spend_mixed_currency: false, unmatched_campaign_sessions: 0 };
const by = (c: ReturnType<typeof candidatesFromRow>) => Object.fromEntries(c.map((x) => [x.metric, x]));

describe("benchmarks derivados do OS (conta manual)", () => {
  const c = by(candidatesFromRow(row, ["BRL"]));
  it("CPL = 2500 ÷ 100 contatos = 25, confiança média (amostra 100)", () => expect([c.CPL.value, c.CPL.confidence, c.CPL.sampleSize]).toEqual([25, "MEDIUM", 100]));
  it("qualificação 40/100; agendamento 32/40; comparecimento 24/32", () => expect([c.QUALIFICATION_RATE.value, c.SCHEDULING_RATE.value, c.SHOW_RATE.value]).toEqual([0.4, 0.8, 0.75]));
  it("amostras abaixo do mínimo: fechamento 6/24 indisponível; ticket com 6 negócios indisponível", () => {
    expect(c.CLOSE_RATE.available).toBe(false);
    expect(c.CLOSE_RATE.reason).toMatch(/Amostra insuficiente/);
    expect(c.AVG_TICKET.available).toBe(false);
  });
  it("amostra de 30 negócios libera taxa; ticket com 10", () => {
    const d = by(candidatesFromRow({ ...row, attended: 40, won: 8, sold_n: 10, sold: "50000.00" }, ["BRL"]));
    expect([d.CLOSE_RATE.value, d.AVG_TICKET.value]).toEqual([0.2, 5000]);
  });
  it("sem gasto vinculado, gasto parcial, moeda mista ou não BRL: CPL indisponível", () => {
    expect(by(candidatesFromRow({ ...row, spend: null }, ["BRL"])).CPL.available).toBe(false);
    expect(by(candidatesFromRow({ ...row, unmatched_campaign_sessions: 3 }, ["BRL"])).CPL.reason).toMatch(/parcial/);
    expect(by(candidatesFromRow(row, ["BRL", "USD"])).CPL.available).toBe(false);
    expect(by(candidatesFromRow(row, ["USD"])).CPL.reason).toMatch(/incompatível/);
    expect(by(candidatesFromRow({ ...row, spend_mixed_currency: true, spend: null }, ["BRL"])).CPL.available).toBe(false);
  });
  it("sem sessões: tudo indisponível, nada zerado", () => {
    expect(candidatesFromRow(null, []).every((x) => !x.available && x.value === null)).toBe(true);
  });
});

describe("compatibilidade de origem × finalidade", () => {
  it("CPL de aquisição de clientes da Qarvon nunca vale para a demanda do empresário", () => {
    expect(checkCompatibility("CLIENT_DEMAND", { origin_class: "OS_B2B_ACQUISITION", currency: "BRL" }).ok).toBe(false);
    expect(checkCompatibility("B2B_ACQUISITION", { origin_class: "OS_CLIENT_DEMAND", currency: "BRL" }).ok).toBe(false);
  });
  it("origens compatíveis e moeda", () => {
    expect(checkCompatibility("CLIENT_DEMAND", { origin_class: "OS_CLIENT_DEMAND", currency: "BRL" }).ok).toBe(true);
    expect(checkCompatibility("B2B_ACQUISITION", { origin_class: "OS_B2B_ACQUISITION", currency: "BRL" }).ok).toBe(true);
    expect(checkCompatibility("CLIENT_DEMAND", { origin_class: "EXTERNAL_MARKET", currency: "BRL" }).ok).toBe(true);
    expect(checkCompatibility("CLIENT_DEMAND", { origin_class: "MANUAL", currency: "USD" }).ok).toBe(false);
  });
});
