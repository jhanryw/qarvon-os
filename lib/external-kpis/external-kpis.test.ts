// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
import { freshness, kpiResponseSchema } from "./contract";
const { santtorinoConfig, fetchKpis } = await import("./sync");

const base = {
  version: "1", snapshot_id: "s1", generated_at: "2027-01-05T10:00:00-03:00", timezone: "America/Sao_Paulo", currency: "BRL",
  period: { from: "2027-01-01", to: "2027-01-05" },
  metrics: [{ key: "net_revenue", value: 100.5, unit: "BRL", reliability: "OK", note: null }],
};

describe("contrato Santtorini v1", () => {
  it("aceita resposta válida", () => expect(kpiResponseSchema.safeParse(base).success).toBe(true));
  it("rejeita campo desconhecido (ex.: dado pessoal)", () => {
    expect(kpiResponseSchema.safeParse({ ...base, customers: [{ cpf: "1" }] }).success).toBe(false);
    expect(kpiResponseSchema.safeParse({ ...base, metrics: [{ ...base.metrics[0], key: "cpf" }] }).success).toBe(false);
  });
  it("valor nulo exige UNAVAILABLE (zero nunca mascara ausência)", () => {
    const bad = { ...base, metrics: [{ key: "cash", value: null, unit: "BRL", reliability: "OK" }] };
    expect(kpiResponseSchema.safeParse(bad).success).toBe(false);
    expect(kpiResponseSchema.safeParse({ ...bad, metrics: [{ ...bad.metrics[0], reliability: "UNAVAILABLE" }] }).success).toBe(true);
  });
  it("rejeita período invertido e indicador duplicado", () => {
    expect(kpiResponseSchema.safeParse({ ...base, period: { from: "2027-02-01", to: "2027-01-01" } }).success).toBe(false);
    expect(kpiResponseSchema.safeParse({ ...base, metrics: [base.metrics[0], base.metrics[0]] }).success).toBe(false);
  });
});

describe("defasagem e configuração", () => {
  const now = new Date("2027-01-05T12:00:00Z");
  it("classifica FRESH/STALE/NEVER", () => {
    expect(freshness("2027-01-05T10:00:00Z", now)).toBe("FRESH");
    expect(freshness("2027-01-04T10:00:00Z", now)).toBe("STALE");
    expect(freshness(null, now)).toBe("NEVER");
  });
  it("exige URL https, token e organização", () => {
    expect(santtorinoConfig({ SANTTORINI_KPI_URL: "http://x", SANTTORINI_KPI_TOKEN: "t", SANTTORINI_ORGANIZATION_ID: "o" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(santtorinoConfig({} as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(santtorinoConfig({ SANTTORINI_KPI_URL: "https://x/k", SANTTORINI_KPI_TOKEN: "t", SANTTORINI_ORGANIZATION_ID: "o" } as unknown as NodeJS.ProcessEnv)).not.toBeNull();
  });
});

describe("fetchKpis", () => {
  const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("valida o payload e não repassa o token na URL", async () => {
    let seen = "";
    const f = (async (u: URL) => { seen = String(u); return new Response(JSON.stringify(base)); }) as unknown as typeof fetch;
    const data = await fetchKpis("https://erp.example/kpis", "segredo", "2027-01-01", "2027-01-05", f);
    expect(data.snapshot_id).toBe("s1");
    expect(seen).not.toContain("segredo");
  });
  it("classifica 401, 429 e payload inválido", async () => {
    await expect(fetchKpis("https://e/k", "t", "a", "b", ok({}, 401))).rejects.toMatchObject({ code: "ERP_AUTH" });
    await expect(fetchKpis("https://e/k", "t", "a", "b", ok({}, 429))).rejects.toMatchObject({ code: "ERP_RATE_LIMITED" });
    await expect(fetchKpis("https://e/k", "t", "a", "b", ok({ x: 1 }))).rejects.toMatchObject({ code: "ERP_INVALID_PAYLOAD" });
  });
});
