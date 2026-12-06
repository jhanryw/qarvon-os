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
// ad_metrics_daily. A fase 2 substituiu isso por UMA consulta com
// .in(entity_id). A fase 3 comprovou que essa consulta em lote é
// vulnerável a truncamento silencioso do PostgREST (db-max-rows): a fase 4
// elimina o risco na origem agregando no próprio Postgres via RPC
// (get_aggregated_metrics_for_entities), que retorna no máximo 1 linha por
// entityId pedido em vez de até entityIds.length × dias do período linhas
// cruas.
describe("getAggregatedMetricsForEntities", () => {
  it("chama a RPC de agregação exatamente uma vez, somando por entidade", async () => {
    let rpcCalls = 0;
    let rpcArgs: unknown;
    createClient.mockResolvedValue({
      rpc: (name: string, args: unknown) => {
        rpcCalls++;
        rpcArgs = args;
        expect(name).toBe("get_aggregated_metrics_for_entities");
        return Promise.resolve({
          data: [
            { entity_id: "camp-1", spend: 15, impressions: 150, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
            { entity_id: "camp-2", spend: 20, impressions: 200, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
            { entity_id: "camp-3", spend: 0, impressions: null, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
          ],
          error: null,
        });
      },
    });

    const result = await getAggregatedMetricsForEntities("CAMPAIGN", ["camp-1", "camp-2", "camp-3"], {
      since: "2026-01-01",
      until: "2026-01-31",
    });

    expect(rpcCalls).toBe(1);
    expect(rpcArgs).toEqual({
      p_organization_id: "org-1",
      p_entity_type: "CAMPAIGN",
      p_entity_ids: ["camp-1", "camp-2", "camp-3"],
      p_since: "2026-01-01",
      p_until: "2026-01-31",
    });
    expect(result.get("camp-1")?.spend).toBe(15);
    expect(result.get("camp-1")?.impressions).toBe(150);
    expect(result.get("camp-2")?.spend).toBe(20);
    // Campanha sem nenhuma linha no período: ainda entra no Map (zerada),
    // nunca omitida — a UI depende de uma entrada por entityId pedido.
    expect(result.get("camp-3")?.spend).toBe(0);
    expect(result.get("camp-3")?.impressions).toBeNull();
  });

  it("sem entityIds, não consulta o banco", async () => {
    const result = await getAggregatedMetricsForEntities("AD", [], { since: "2026-01-01", until: "2026-01-31" });

    expect(createClient).not.toHaveBeenCalled();
    expect(result.size).toBe(0);
  });

  // Defesa contra a mesma classe de truncamento silencioso comprovada na
  // fase 3: mesmo que a RPC devolva menos entidades do que as pedidas (o
  // que não deveria ocorrer, dado o LEFT JOIN a partir de unnest), a
  // função precisa falhar alto em vez de tratar a ausência como "sem
  // métricas" silenciosamente.
  it("detecta resposta incompleta da RPC (menos entidades do que as pedidas) e falha alto", async () => {
    createClient.mockResolvedValue({
      rpc: () =>
        Promise.resolve({
          data: [
            { entity_id: "ad-1", spend: 10, impressions: 100, clicks: null, leads: null, conversations_started: null, purchases: null, conversion_value: null, add_to_cart: null },
          ],
          error: null,
        }),
    });

    await expect(
      getAggregatedMetricsForEntities("AD", ["ad-1", "ad-2"], { since: "2026-01-01", until: "2026-12-06" }),
    ).rejects.toThrow(/incompleta/i);
  });
});
