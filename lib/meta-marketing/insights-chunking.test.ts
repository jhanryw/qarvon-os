import { describe, expect, it, vi } from "vitest";
import { MetaMarketingClient, splitDateRange } from "@/lib/meta-marketing/client";

const ok = (rows: unknown[]) => new Response(JSON.stringify({ data: rows }), { status: 200 });

describe("insights em janelas", () => {
  it("divide o intervalo em janelas inclusivas sem lacunas", () => {
    expect(splitDateRange("2026-12-01", "2026-12-07", 3)).toEqual([
      { since: "2026-12-01", until: "2026-12-03" }, { since: "2026-12-04", until: "2026-12-06" }, { since: "2026-12-07", until: "2026-12-07" },
    ]);
  });
  it("nível ad usa janelas de 3 dias", async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => ok([]));
    const c = new MetaMarketingClient({ accessToken: "t", fetchImpl: fetchImpl as unknown as typeof fetch, sleepImpl: async () => {} });
    await c.getInsights({ adAccountMetaId: "1", level: "ad", since: "2026-12-01", until: "2026-12-07" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
  it("divide a janela ao receber 'reduce the amount of data'", async () => {
    let n = 0;
    const fetchImpl = vi.fn().mockImplementation(async () => {
      n += 1;
      return n === 1 ? new Response(JSON.stringify({ error: { message: "Please reduce the amount of data you're asking for", code: 1 } }), { status: 400 }) : ok([{ a: 1 }]);
    });
    const c = new MetaMarketingClient({ accessToken: "t", fetchImpl: fetchImpl as unknown as typeof fetch, sleepImpl: async () => {} });
    const rows = await c.getInsights({ adAccountMetaId: "1", level: "account", since: "2026-12-01", until: "2026-12-04" });
    expect(rows).toHaveLength(2);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
