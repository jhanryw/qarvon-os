// @vitest-environment node
//
// node (não jsdom): integration.ts importa (transitivamente, via
// lib/supabase/admin.ts) "server-only" — mesmo motivo de
// lib/integrations/meta/dispatch.test.ts.
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  getMetaMarketingIntegrationSettings,
  upsertMetaMarketingIntegrationSettings,
  getMetaMarketingClientForOrganization,
} = await import("@/lib/meta-marketing/integration");

type FakeResponse = { data: unknown; error: unknown };

function fakeSupabase(responses: FakeResponse[], rpcResponse?: FakeResponse) {
  let cursor = 0;
  const next = () => {
    const response = responses[cursor];
    cursor += 1;
    return Promise.resolve(response ?? { data: null, error: null });
  };
  const chain = { select: () => chain, eq: () => chain, maybeSingle: next };
  return { from: () => chain, rpc: vi.fn().mockResolvedValue(rpcResponse ?? { data: null, error: null }) };
}

const ORG_ID = "org-1";

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
  createAdminClient.mockReset();
  getTenantContext.mockResolvedValue({ organizationId: ORG_ID });
  vi.stubEnv("META_TOKEN_ENCRYPTION_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getMetaMarketingIntegrationSettings", () => {
  it("nunca inclui o token na resposta — só has_access_token", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], { data: [{ api_version: "v24.0", active: true, has_access_token: true }], error: null }),
    );

    const result = await getMetaMarketingIntegrationSettings();
    expect(result).toEqual({ apiVersion: "v24.0", active: true, hasAccessToken: true });
    expect(result).not.toHaveProperty("accessToken");
  });
});

describe("upsertMetaMarketingIntegrationSettings", () => {
  it("recusa salvar um token novo sem META_TOKEN_ENCRYPTION_KEY configurada", async () => {
    vi.stubEnv("META_TOKEN_ENCRYPTION_KEY", "");
    createClient.mockResolvedValue(fakeSupabase([]));

    await expect(
      upsertMetaMarketingIntegrationSettings({ accessToken: "novo-token" }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
  });

  it("classifica erro de pgcrypto (42883) como ENCRYPTION_ERROR com correlationId", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], {
        data: null,
        error: { code: "42883", message: "function public.pgp_sym_encrypt(text, text) does not exist" },
      }),
    );

    await expect(upsertMetaMarketingIntegrationSettings({ accessToken: "novo-token" })).rejects.toMatchObject({
      code: "ENCRYPTION_ERROR",
      correlationId: expect.any(String),
    });
  });

  it("classifica erro de acesso negado (QARVON_NO_ACCESS) como NO_ACCESS", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], { data: null, error: { code: null, message: "QARVON_NO_ACCESS" } }),
    );

    await expect(upsertMetaMarketingIntegrationSettings({ active: true })).rejects.toMatchObject({
      code: "NO_ACCESS",
    });
  });

  it("salva sem exigir a chave quando nenhum token novo é enviado", async () => {
    createClient.mockResolvedValue(
      fakeSupabase([], { data: [{ api_version: "v24.0", active: true, has_access_token: true }], error: null }),
    );

    const result = await upsertMetaMarketingIntegrationSettings({ active: true });
    expect(result.hasAccessToken).toBe(true);
  });
});

describe("getMetaMarketingClientForOrganization", () => {
  function fakeAdminClient(integration: { api_version: string; active: boolean } | null, token: string | null) {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: () => Promise.resolve({ data: integration, error: null }) };
    return { from: () => chain, rpc: vi.fn().mockResolvedValue({ data: token, error: null }) };
  }

  it("lança META_NOT_CONFIGURED quando a integração não está ativa", async () => {
    createAdminClient.mockReturnValue(fakeAdminClient({ api_version: "v24.0", active: false }, null));

    await expect(getMetaMarketingClientForOrganization(ORG_ID)).rejects.toMatchObject({ code: "META_NOT_CONFIGURED" });
  });

  it("lança META_NOT_CONFIGURED quando não há token decifrável", async () => {
    createAdminClient.mockReturnValue(fakeAdminClient({ api_version: "v24.0", active: true }, null));

    await expect(getMetaMarketingClientForOrganization(ORG_ID)).rejects.toMatchObject({ code: "META_NOT_CONFIGURED" });
  });

  it("monta um client com a api_version configurada quando tudo está ok", async () => {
    createAdminClient.mockReturnValue(fakeAdminClient({ api_version: "v23.0", active: true }, "token-decifrado"));

    const client = await getMetaMarketingClientForOrganization(ORG_ID);
    expect(client).toBeDefined();
  });
});
