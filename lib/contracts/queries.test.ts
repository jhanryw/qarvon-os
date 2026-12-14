// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ContractWithClient } from "@/lib/contracts/queries";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { listContractsNeedingAttention } = await import("@/lib/contracts/queries");

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: "org-1", organization: { timezone: "America/Fortaleza" } });
  createClient.mockReset();
});

// Só os campos que a função de fato lê (status, ends_at) — o resto é
// irrelevante para este teste, por isso o cast.
const PAST_DUE_CONTRACT = {
  id: "c1",
  status: "ACTIVE" as const,
  ends_at: "2020-01-01",
  client: null,
} as unknown as ContractWithClient;

// Antes da fase 2 da auditoria de performance, a página de Contratos
// chamava listContracts() E listContractsNeedingAttention() juntas — a
// segunda refaz listContracts() por dentro, duplicando as mesmas 2
// consultas (contracts + clients) na mesma requisição. Este teste trava
// que, quando os contratos já carregados são passados, NENHUMA consulta
// nova é feita.
describe("listContractsNeedingAttention", () => {
  it("quando recebe contracts já carregado, não consulta o banco", async () => {
    const result = await listContractsNeedingAttention([PAST_DUE_CONTRACT]);

    // getTenantContext só lê o timezone (B08) e é memoizado por requisição.
    expect(createClient).not.toHaveBeenCalled();
    expect(result).toEqual([{ ...PAST_DUE_CONTRACT, attentionReason: "PAST_END_DATE" }]);
  });

  it("sem argumento, continua buscando os contratos sozinha (chamadas isoladas, como o dashboard gerencial)", async () => {
    getTenantContext.mockResolvedValue({ organizationId: "org-1", organization: { timezone: "America/Fortaleza" } });
    const contractsChain = {
      select: () => contractsChain,
      eq: () => contractsChain,
      order: () => Promise.resolve({ data: [PAST_DUE_CONTRACT], error: null }),
    };
    const clientsChain = {
      select: () => clientsChain,
      eq: () => clientsChain,
      in: () => Promise.resolve({ data: [], error: null }),
    };
    createClient.mockResolvedValue({
      from: (table: string) => (table === "contracts" ? contractsChain : clientsChain),
    });

    const result = await listContractsNeedingAttention();

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ ...PAST_DUE_CONTRACT, client: null, attentionReason: "PAST_END_DATE" }]);
  });
});
