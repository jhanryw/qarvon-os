// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { getAggregatedMetricsForEntities } = await import("@/lib/meta-marketing/queries");

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1" });
  createClient.mockReset();
});

// Antes da fase 2 da auditoria de performance, o dashboard de tráfego pago
// por cliente chamava getAggregatedMetricsForEntity uma vez POR campanha,
// uma vez por conjunto de anúncios e uma vez por anúncio — N consultas a
// ad_metrics_daily. getAggregatedMetricsForEntities substitui isso por UMA
// consulta com .in(entity_id) para todas as entidades do mesmo nível.
describe("getAggregatedMetricsForEntities", () => {
  it("consulta ad_metrics_daily exatamente uma vez para várias campanhas, somando por entidade", async () => {
    let fromCalls = 0;
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      gte: () => chain,
      lte: () => chain,
      then: (resolve: (value: unknown) => void) =>
        resolve({
          data: [
            { entity_id: "camp-1", spend: 10, impressions: 100, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
            { entity_id: "camp-1", spend: 5, impressions: 50, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
            { entity_id: "camp-2", spend: 20, impressions: 200, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
          ],
          error: null,
          count: 3,
        }),
    };
    createClient.mockResolvedValue({
      from: () => {
        fromCalls++;
        return chain;
      },
    });

    const result = await getAggregatedMetricsForEntities("CAMPAIGN", ["camp-1", "camp-2", "camp-3"], {
      since: "2026-01-01",
      until: "2026-01-31",
    });

    expect(fromCalls).toBe(1);
    expect(result.get("camp-1")?.spend).toBe(15);
    expect(result.get("camp-1")?.impressions).toBe(150);
    expect(result.get("camp-2")?.spend).toBe(20);
    // Campanha sem nenhuma linha no período: ainda entra no Map (zerada),
    // nunca omitida — a UI depende de uma entrada por entityId pedido.
    expect(result.get("camp-3")?.spend).toBe(0);
  });

  it("sem entityIds, não consulta o banco", async () => {
    const result = await getAggregatedMetricsForEntities("AD", [], { since: "2026-01-01", until: "2026-01-31" });

    expect(createClient).not.toHaveBeenCalled();
    expect(result.size).toBe(0);
  });

  // Auditoria de performance fase 3: verificado empiricamente contra
  // PostgREST real que, com db-max-rows configurado, uma consulta deste
  // tamanho (entityIds × dias do período) pode ser truncada pelo
  // PostgREST com HTTP 200 e SEM erro — count (de Content-Range, não
  // afetado pelo limite) é a única forma de detectar isso. Sem esta
  // trava, a soma seria calculada sobre dados incompletos silenciosamente.
  it("detecta truncamento do PostgREST (count exato maior que as linhas recebidas) e falha alto", async () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      gte: () => chain,
      lte: () => chain,
      then: (resolve: (value: unknown) => void) =>
        resolve({
          data: [
            { entity_id: "ad-1", spend: 10, impressions: 100, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
          ],
          error: null,
          // count real é maior que as linhas de fato recebidas: truncado.
          count: 9180,
        }),
    };
    createClient.mockResolvedValue({ from: () => chain });

    await expect(
      getAggregatedMetricsForEntities("AD", ["ad-1"], { since: "2026-01-01", until: "2026-12-06" }),
    ).rejects.toThrow(/truncad/i);
  });
});
