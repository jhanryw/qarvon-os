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

// Hotfix P0 (bug confirmado em produção, digest "3164626847"): a conta
// real tinha 1.158 anúncios. A RPC (fase 4) já reduz o retorno a no
// máximo 1 linha por entidade, mas 1.158 linhas ainda excedem
// db-max-rows=1000 do PostgREST — a mesma classe de truncamento que a
// RPC deveria ter eliminado, só que no nível de "1 linha por entidade"
// em vez de "1 linha por dia por entidade". A correção processa
// entityIds em lotes de 300 (bem abaixo de qualquer db-max-rows
// plausível), nunca numa única chamada.
function fakeRowFor(entityId: string) {
  return {
    entity_id: entityId,
    spend: 1,
    impressions: 10,
    clicks: null,
    leads: null,
    conversations_started: null,
    purchases: null,
    conversion_value: null,
    add_to_cart: null,
  };
}

function idsFor(count: number, prefix = "ad"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}-${i}`);
}

describe("getAggregatedMetricsForEntities — lotes (hotfix contas com muitas entidades)", () => {
  it.each([999, 1000, 1001])(
    "%i entidades: processa em lotes de no máximo 300, nenhuma entidade perdida",
    async (count) => {
      let rpcCalls = 0;
      createClient.mockResolvedValue({
        rpc: (_name: string, args: { p_entity_ids: string[] }) => {
          rpcCalls++;
          expect(args.p_entity_ids.length).toBeLessThanOrEqual(300);
          return Promise.resolve({ data: args.p_entity_ids.map(fakeRowFor), error: null });
        },
      });

      const ids = idsFor(count);
      const result = await getAggregatedMetricsForEntities("AD", ids, { since: "2026-01-01", until: "2026-12-06" });

      expect(rpcCalls).toBe(Math.ceil(count / 300));
      expect(result.size).toBe(count);
    },
  );

  it("1.158 entidades (cenário real do bug): processa em lotes, nunca uma única chamada com mais de 300 ids, e nenhuma entidade é perdida ou duplicada", async () => {
    let rpcCalls = 0;
    const batchSizes: number[] = [];
    createClient.mockResolvedValue({
      rpc: (_name: string, args: { p_entity_ids: string[] }) => {
        rpcCalls++;
        batchSizes.push(args.p_entity_ids.length);
        expect(args.p_entity_ids.length).toBeLessThanOrEqual(300);
        return Promise.resolve({ data: args.p_entity_ids.map(fakeRowFor), error: null });
      },
    });

    const ids = idsFor(1158);
    const result = await getAggregatedMetricsForEntities("AD", ids, { since: "2026-01-01", until: "2026-12-06" });

    expect(rpcCalls).toBe(4); // ceil(1158 / 300)
    expect(batchSizes.reduce((a, b) => a + b, 0)).toBe(1158);
    expect(result.size).toBe(1158);
    // Nenhum entityId duplicado ou ausente no resultado final.
    expect(new Set(ids).size).toBe(result.size);
    for (const id of ids) {
      expect(result.has(id)).toBe(true);
    }
  });

  it("5.000 entidades: todos os lotes completos, nenhuma entidade omitida", async () => {
    let rpcCalls = 0;
    createClient.mockResolvedValue({
      rpc: (_name: string, args: { p_entity_ids: string[] }) => {
        rpcCalls++;
        return Promise.resolve({ data: args.p_entity_ids.map(fakeRowFor), error: null });
      },
    });

    const ids = idsFor(5000);
    const result = await getAggregatedMetricsForEntities("AD", ids, { since: "2026-01-01", until: "2026-12-06" });

    expect(rpcCalls).toBe(Math.ceil(5000 / 300));
    expect(result.size).toBe(5000);
  });

  it("um lote truncado (db-max-rows abaixo do tamanho do lote) falha alto, identificando o lote problemático", async () => {
    let call = 0;
    createClient.mockResolvedValue({
      rpc: (_name: string, args: { p_entity_ids: string[] }) => {
        call++;
        // Simula truncamento apenas no segundo lote.
        const rows = call === 2 ? args.p_entity_ids.slice(0, 100).map(fakeRowFor) : args.p_entity_ids.map(fakeRowFor);
        return Promise.resolve({ data: rows, error: null });
      },
    });

    const ids = idsFor(700); // 3 lotes de até 300
    await expect(
      getAggregatedMetricsForEntities("AD", ids, { since: "2026-01-01", until: "2026-12-06" }),
    ).rejects.toThrow(/incompleta/i);
  });
});
