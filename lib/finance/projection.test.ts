import { describe, expect, it } from "vitest";
import { buildProjection, computeNonContractRecurring, projectHorizons, type ProjectionContract, type ProjectionTemplate } from "@/lib/finance/projection";
import { computeLtv } from "@/lib/finance/ltv";

const contract: ProjectionContract = {
  id: "c1", client_id: "k", renewed_from_contract_id: null, status: "ACTIVE", billing_type: "RECURRING",
  monthly_value: "1000", total_value: null, billing_day: 10, starts_at: "2026-01-01", ends_at: null,
};
const template: ProjectionTemplate = {
  id: "t1", kind: "EXPENSE", description: "Aluguel", supplier_name: null, client_id: null,
  amount: "100", due_day: 31, starts_at: "2027-01-01", ends_at: null, active: true,
};
const base = { today: "2027-01-01", until: "2027-03-31", titles: [], generated: [], contracts: [contract], templates: [template] };
const dates = (events: ReturnType<typeof buildProjection>, key: string) => events.filter((e) => e.key.startsWith(key)).map((e) => e.date);

describe("projeção", () => {
  it("prevê meses ainda não gerados, com fim de mês ajustado", () => {
    const events = buildProjection(base);
    expect(dates(events, "c:c1")).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(dates(events, "r:t1")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(events.every((e) => !e.generated)).toBe(true);
  });
  it("não repete o que já foi lançado (mesmo pago ou cancelado)", () => {
    const events = buildProjection({ ...base, generated: [{ contractId: "c1", competenceDate: "2027-02-01" }, { templateId: "t1", competenceDate: "2027-01-01" }] });
    expect(dates(events, "c:c1")).toEqual(["2027-01-10", "2027-03-10"]);
    expect(dates(events, "r:t1")).toEqual(["2027-02-28", "2027-03-31"]);
  });
  it("respeita encerramento, rescisão e recorrência interrompida", () => {
    const ended = buildProjection({ ...base, contracts: [{ ...contract, ends_at: "2027-01-31" }], templates: [{ ...template, active: false }] });
    expect(ended.map((e) => e.date)).toEqual(["2027-01-10"]);
    expect(buildProjection({ ...base, templates: [], contracts: [{ ...contract, status: "TERMINATED" }] })).toEqual([]);
  });
  it("renovação não cobra duas vezes o mês da virada", () => {
    const renewal = { ...contract, id: "c2", renewed_from_contract_id: "c1", monthly_value: "1500", starts_at: "2027-02-15" };
    const events = buildProjection({ ...base, templates: [], contracts: [contract, renewal] });
    expect(events.map((e) => [e.key, e.amount])).toEqual([["c:c1:2027-01", 1000], ["c:c2:2027-02", 1500], ["c:c2:2027-03", 1500]]);
  });
  it("vencidos ficam fora, salvo no cenário sem inadimplência; ajuste é só simulação", () => {
    const events = buildProjection({
      ...base, contracts: [], templates: [],
      titles: [
        { id: "late", direction: "IN", date: "2026-12-01", open: 500, label: "x", clientId: null, source: "MANUAL" },
        { id: "next", direction: "IN", date: "2027-01-20", open: 200, label: "y", clientId: null, source: "MANUAL" },
        { id: "owed", direction: "OUT", date: "2026-12-01", open: 50, label: "z", clientId: null, source: "MANUAL" },
      ],
    });
    const at30 = (scenario = {}) => projectHorizons(events, 1000, "2027-01-01", scenario).horizons[0].balance;
    expect(at30()).toBe(1150);
    expect(at30({ includeOverdue: true })).toBe(1650);
    expect(at30({ adjustments: { next: { amount: 100 } } })).toBe(1050);
    expect(at30({ adjustments: { next: { date: "2027-06-01" } } })).toBe(950);
    expect(events.find((e) => e.key === "next")!.amount).toBe(200);
  });
  it("recorrente não contratual ignora despesas e interrompidas", () => {
    const revenue = { ...template, kind: "REVENUE" as const };
    expect(computeNonContractRecurring([revenue, template, { ...revenue, active: false }], "2027-02-01")).toBe(100);
  });
});

describe("LTV", () => {
  const record = { historical_amount: "5000", cutoff_date: "2027-01-01", source: "planilha", notes: null, created_at: "" };
  const receipts = [
    { paid_at: "2026-12-31", amount: "300" },
    { paid_at: "2027-01-01", amount: "400.10" }, // parcial
    { paid_at: "2027-02-01", amount: "99.90" },
  ];
  const input = { record, receipts, events: [], contracts: [], horizonEnd: "2028-01-01" };

  it("soma histórico e sistema sem sobrepor o período anterior ao corte", () => {
    expect(computeLtv(input)).toMatchObject({ historical: 5000, system: 500, total: 5500, beforeCutoff: 300 });
  });
  it("estorno sai da conta porque só entram recebimentos válidos", () => {
    expect(computeLtv({ ...input, receipts: receipts.slice(0, 2) }).total).toBe(5400.1);
  });
  it("sem registro, o marco padrão é 01/01/2027", () => {
    expect(computeLtv({ ...input, record: null })).toMatchObject({ cutoff: "2027-01-01", historical: 0, total: 500 });
  });
  it("só projeta com vigência definida", () => {
    expect(computeLtv(input).projected).toBeNull();
    const open = { status: "ACTIVE", billing_type: "RECURRING", ends_at: null };
    expect(computeLtv({ ...input, contracts: [open] }).projected).toBeNull();
    const events = buildProjection({ ...base, templates: [] }).map((e) => e);
    expect(computeLtv({ ...input, events, contracts: [{ ...open, ends_at: "2027-03-31" }], horizonEnd: "2027-03-31" })).toMatchObject({ contracted: 3000, projected: 8500 });
  });
});
