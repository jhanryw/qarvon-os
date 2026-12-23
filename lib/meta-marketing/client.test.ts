import { describe, expect, it, vi } from "vitest";
import { MetaMarketingClient } from "@/lib/meta-marketing/client";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

// sleepImpl nunca espera de verdade — só registra que o backoff foi
// chamado, para os testes de retry não serem lentos.
function instantSleep() {
  return vi.fn().mockResolvedValue(undefined);
}

describe("MetaMarketingClient — paginação", () => {
  it("segue paging.next até a última página e junta todos os data[]", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { data: [{ id: "1" }], paging: { next: "https://graph.facebook.com/v24.0/next-page" } }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { data: [{ id: "2" }] }));

    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl, sleepImpl: instantSleep() });
    const result = await client.listAdAccounts();

    expect(result).toEqual([{ id: "1" }, { id: "2" }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toBe("https://graph.facebook.com/v24.0/next-page");
  });
});

describe("MetaMarketingClient — retry/backoff", () => {
  it("tenta de novo em erro de rate limit (código 17) e tem sucesso na 2ª tentativa", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: { message: "rate limited", code: 17 } }))
      .mockResolvedValueOnce(jsonResponse(200, { data: [{ id: "123", name: "Conta" }] }));

    const sleepImpl = instantSleep();
    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl, sleepImpl, maxRetries: 3 });
    const result = await client.listAdAccounts();

    expect(result).toEqual([{ id: "123", name: "Conta" }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleepImpl).toHaveBeenCalledTimes(1);
  });

  it("não tenta de novo em erro de token inválido (código 190) — propaga na primeira tentativa", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(401, { error: { message: "invalid token", code: 190 } }));
    const sleepImpl = instantSleep();

    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl, sleepImpl, maxRetries: 3 });
    await expect(client.listAdAccounts()).rejects.toMatchObject({ httpStatus: 401 });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleepImpl).not.toHaveBeenCalled();
  });

  it("desiste após maxRetries e propaga o último erro", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(503, { error: { message: "service unavailable" } }));
    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl, sleepImpl: instantSleep(), maxRetries: 2 });

    await expect(client.listAdAccounts()).rejects.toMatchObject({ httpStatus: 503 });
    expect(fetchImpl).toHaveBeenCalledTimes(3); // tentativa inicial + 2 retries
  });
});

describe("MetaMarketingClient — construção de URL", () => {
  it("adiciona o prefixo act_ ao id da conta e o access_token na query string", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { data: [] }));
    const client = new MetaMarketingClient({ accessToken: "SEGREDO", fetchImpl });

    await client.getEntityPage("123456", "campaigns", null, 100);

    const url = new URL(fetchImpl.mock.calls[0][0] as string);
    expect(url.pathname).toBe("/v24.0/act_123456/campaigns");
    expect(url.searchParams.get("access_token")).toBe("SEGREDO");
  });

  it("insights no nível account não pede campaign_id/adset_id/ad_id como campo", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { data: [] }));
    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl });

    await client.getInsightsWindow({ adAccountMetaId: "123", level: "account", since: "2026-12-01", until: "2026-12-01" });

    const url = new URL(fetchImpl.mock.calls[0][0] as string);
    const fields = url.searchParams.get("fields") ?? "";
    expect(fields).not.toContain("campaign_id");
    expect(fields).not.toContain("adset_id");
    expect(fields).not.toContain("ad_id");
  });

  it("insights no nível ad pede campaign_id, adset_id e ad_id", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { data: [] }));
    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl });

    await client.getInsightsWindow({ adAccountMetaId: "123", level: "ad", since: "2026-12-01", until: "2026-12-01" });

    const url = new URL(fetchImpl.mock.calls[0][0] as string);
    const fields = url.searchParams.get("fields") ?? "";
    expect(fields).toContain("campaign_id");
    expect(fields).toContain("adset_id");
    expect(fields).toContain("ad_id");
  });
});

describe("MetaMarketingClient — timeout", () => {
  it("aborta e lança AbortError quando a requisição excede timeoutMs", async () => {
    const fetchImpl = vi.fn((_url: string, init?: { signal?: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    });

    const client = new MetaMarketingClient({ accessToken: "token", fetchImpl: fetchImpl as unknown as typeof fetch, timeoutMs: 5 });
    await expect(client.listAdAccounts()).rejects.toMatchObject({ name: "AbortError" });
  });
});
