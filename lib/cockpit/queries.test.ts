import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ requireExecutive: vi.fn() }));
const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown>, failing: new Set<string>() }));
const finance = vi.hoisted(() => ({
  getCashBalance: vi.fn(), getCompetenceRevenue: vi.fn(), getDre: vi.fn(), getMrr: vi.fn(), getOpenPayables: vi.fn(),
  getOpenReceivables: vi.fn(), getOverduePayables: vi.fn(), getOverdueReceivables: vi.fn(), getPaidExpenses: vi.fn(), getReceivedRevenue: vi.fn(),
  getNonContractMrr: vi.fn(), getReceivedRecurringRevenue: vi.fn(),
}));

vi.mock("@/lib/cockpit/access", () => access);
vi.mock("@/lib/finance/metrics", () => finance);
vi.mock("@/lib/finance/projection-queries", () => ({ getCashForecast: vi.fn(async () => ({ today: "2026-12-13", balance: 50, events: [] })) }));
vi.mock("@/lib/finance/portfolio-queries", () => ({ getPortfolio: vi.fn(async () => null) }));
vi.mock("@/lib/cockpit/goals", () => ({ listGoals: vi.fn(async () => []) }));
vi.mock("@/lib/crm-dashboard/queries", () => ({
  getCrmDashboardData: vi.fn(async () => ({ leadsReceived: 3, proposalsCount: 1, dealsCount: 1, newMrr: 500, cohortConversionRate: null })),
}));
vi.mock("@/lib/dashboard/queries", () => ({
  getDashboardOverview: vi.fn(async () => ({ openPipeline: { count: 2, totalEstimatedValue: 100 } })),
}));
vi.mock("@/lib/public-forms/analytics-queries", () => ({ getAcquisitionSummary: vi.fn(async () => ({ total: null, byMacro: [] })) }));
vi.mock("@/lib/production/queries", () => ({ listProductionTasks: vi.fn(async () => []) }));
vi.mock("@/lib/contracts/queries", () => ({ listContractsNeedingAttention: vi.fn(async () => []) }));
vi.mock("@/lib/clients/alignments", () => ({ listClientsOverdueForFollowUp: vi.fn(async () => []) }));
vi.mock("@/lib/meta-marketing/queries", () => ({
  getAggregatedMetricsForEntities: vi.fn(async (_t: string, ids: string[]) =>
    new Map(ids.map((id) => [id, { spend: 10, impressions: 100, clicks: 1, leads: null, conversationsStarted: 2, purchases: null }]))),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => {
    const builder = (name: string) => {
      const chain: Record<string, unknown> = {
        then: (resolve: (v: unknown) => void) =>
          resolve(db.failing.has(name) ? { data: null, error: { message: "x" } } : { data: db.tables[name] ?? [], error: null, count: 0 }),
      };
      for (const m of ["select", "eq", "is", "not", "neq", "in", "gte", "lte", "lt"]) chain[m] = () => chain;
      return chain;
    };
    return { from: builder, rpc: builder };
  }),
}));

import { getCockpitSnapshot } from "./queries";
import { AppError } from "@/lib/errors";
import { getAggregatedMetricsForEntities } from "@/lib/meta-marketing/queries";

const NOW = new Date("2026-12-13T12:00:00Z");
const all = async () => {
  const snapshot = await getCockpitSnapshot(undefined, NOW);
  return { snapshot, get: (key: string) => snapshot.sections.flatMap((s) => s.indicators).find((i) => i.key === key)! };
};

beforeEach(() => {
  db.tables = {};
  db.failing.clear();
  access.requireExecutive.mockResolvedValue({ organizationId: "o", organization: { timezone: "America/Fortaleza" }, profile: { role: "ADMIN" } });
  for (const fn of Object.values(finance)) fn.mockReset().mockResolvedValue(0);
  finance.getDre.mockResolvedValue({ operatingResult: 100, netRevenue: 200, pendingClassificationRevenue: 0 });
});

describe("getCockpitSnapshot", () => {
  it("nega antes de consultar qualquer dado", async () => {
    access.requireExecutive.mockRejectedValue(new AppError("FORBIDDEN", "Acesso restrito à diretoria."));
    await expect(getCockpitSnapshot()).rejects.toThrow("restrito");
    expect(finance.getMrr).not.toHaveBeenCalled();
  });

  it("usa o MRR canônico e o dia no fuso da organização", async () => {
    finance.getMrr.mockResolvedValue(1234);
    const { snapshot, get } = await all();
    expect(get("mrr").value).toBe(1234);
    expect(finance.getMrr).toHaveBeenCalledWith("2026-12-13");
    const late = await getCockpitSnapshot(undefined, new Date("2027-01-01T01:00:00Z"));
    expect(late.today).toBe("2026-12-31");
    expect(snapshot.period.from).toBe("2026-12-01");
  });

  it("falha de fonte vira indisponível, nunca zero", async () => {
    finance.getMrr.mockRejectedValue(new AppError("DATABASE_ERROR", "Falha."));
    db.failing.add("clients");
    const { get } = await all();
    expect(get("mrr")).toMatchObject({ value: null, status: "UNAVAILABLE" });
    expect(get("clients")).toMatchObject({ value: null, status: "UNAVAILABLE" });
    expect(get("cash").status).toBe("UNAVAILABLE"); // sem conta financeira
    expect(get("approval").value).toBeNull();
  });

  it("separa contas internas e marca resultado parcial", async () => {
    db.tables.clients = [
      { id: "1", status: "ACTIVE", is_internal: false },
      { id: "2", status: "ACTIVE", is_internal: true },
    ];
    finance.getDre.mockResolvedValue({ operatingResult: 1, netRevenue: 2, pendingClassificationRevenue: 50 });
    const { get } = await all();
    expect(get("clients").value).toBe(1);
    expect(get("internal").value).toBe(1);
    expect(get("operating").status).toBe("PARTIAL");
  });

  it("não mistura moedas e sinaliza coleta velha", async () => {
    db.tables.ad_accounts = [
      { id: "a", currency: "BRL", last_synced_at: "2026-12-13T10:00:00Z" },
      { id: "b", currency: "USD", last_synced_at: "2026-12-01T10:00:00Z" },
    ];
    const { snapshot, get } = await all();
    expect(get("spend-BRL")).toMatchObject({ value: 10, status: "OK" });
    expect(get("spend-USD").status).toBe("STALE");
    expect(get("leads-BRL").value).toBeNull();
    expect(snapshot.attention.some((a) => a.origin === "Dados")).toBe(true);
  });

  it("conta sem coleta no período não vira investimento zero", async () => {
    db.tables.ad_accounts = [{ id: "a", currency: "BRL", last_synced_at: "2026-12-13T10:00:00Z" }];
    vi.mocked(getAggregatedMetricsForEntities).mockResolvedValueOnce(
      new Map([["a", { spend: 0, impressions: null, clicks: null, leads: null, conversationsStarted: null, purchases: null }]]) as never,
    );
    const { get } = await all();
    expect(get("spend-BRL")).toMatchObject({ value: null, status: "UNAVAILABLE" });
  });

  it("todo indicador declara definição, fonte, período, atualização e indisponibilidade", async () => {
    db.tables.ad_accounts = [{ id: "a", currency: "BRL", last_synced_at: "2026-12-13T10:00:00Z" }];
    const { snapshot } = await all();
    for (const i of snapshot.sections.flatMap((s) => s.indicators)) {
      expect([i.definition, i.source, i.period].every(Boolean), i.key).toBe(true);
      if (i.status === "UNAVAILABLE") expect(i.value === null && !!i.reason, i.key).toBe(true);
      else expect(i.value !== null && i.updatedAt !== undefined, i.key).toBe(true);
    }
  });

  it("alerta recebíveis vencidos com evidência e link", async () => {
    finance.getOverdueReceivables.mockResolvedValue(50);
    const { snapshot } = await all();
    expect(snapshot.attention[0]).toMatchObject({ priority: "CRITICAL", href: "/financeiro/receber" });
  });
});
