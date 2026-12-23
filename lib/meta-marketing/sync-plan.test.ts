import { describe, expect, it } from "vitest";
import { daysBetween, INSIGHTS_CHUNK_DAYS, splitDateRange } from "@/lib/meta-marketing/client";
import { MetaApiError } from "@/lib/meta-marketing/errors";
import { buildPlan, classify, incrementalSince, retryDelaySeconds, shrink, type Unit } from "@/lib/meta-marketing/sync-plan";
import { describeSync } from "@/lib/meta-marketing/sync-status";
import type { SyncLog } from "@/lib/meta-marketing/types";

const metrics = (u: Unit[]) => u.filter((x): x is Extract<Unit, { t: "metrics" }> => x.t === "metrics");

describe("plano em lotes", () => {
  it("divide o intervalo em janelas inclusivas sem lacunas", () => {
    expect(splitDateRange("2026-12-01", "2026-12-07", 3)).toEqual([
      { since: "2026-12-01", until: "2026-12-03" }, { since: "2026-12-04", until: "2026-12-06" }, { since: "2026-12-07", until: "2026-12-07" },
    ]);
  });
  it("um ano de histórico vira muitos lotes curtos, do mais recente para o mais antigo, cobrindo todo dia uma vez por nível", () => {
    const plan = buildPlan("HISTORICAL", "2025-12-21", "2026-12-21");
    const units = metrics(plan.queue);
    expect(units.length).toBeGreaterThan(200);
    for (const u of units) expect(daysBetween(u.since, u.until)).toBeLessThan(INSIGHTS_CHUNK_DAYS[u.level]);
    for (const level of ["account", "campaign", "adset", "ad"]) {
      expect(units.filter((u) => u.level === level).reduce((n, u) => n + daysBetween(u.since, u.until) + 1, 0)).toBe(366);
    }
    const marks = units.flatMap((u) => (u.mark ? [u.mark] : []));
    expect(marks[0].until).toBe("2026-12-21");
    expect(marks.at(-1)!.since).toBe("2025-12-21");
  });
  it("incremental começa pelo mais antigo e revê a janela de atribuição a partir do que está completo", () => {
    expect(incrementalSince("2026-12-01", "2026-12-20", "2026-12-21", 28)).toBe("2026-11-03");
    expect(incrementalSince(null, null, "2026-12-21", 28)).toBe("2026-11-23");
    expect(metrics(buildPlan("INCREMENTAL", "2026-11-23", "2026-12-21").queue)[0].since).toBe("2026-11-23");
  });
  it("consulta grande demais é dividida (o marcador fica na segunda metade); um único dia reduz a página; depois desiste", () => {
    const tooMuch = new MetaApiError(400, { message: "Please reduce the amount of data", code: 1 }, "x");
    const mark = { since: "2026-12-01", until: "2026-12-04" };
    expect(shrink({ t: "metrics", level: "account", ...mark, mark }, tooMuch)).toEqual([
      { t: "metrics", level: "account", since: "2026-12-01", until: "2026-12-02" },
      { t: "metrics", level: "account", since: "2026-12-03", until: "2026-12-04", mark },
    ]);
    const oneDay: Unit = { t: "metrics", level: "ad", since: "2026-12-01", until: "2026-12-01" };
    expect(shrink(oneDay, tooMuch)).toEqual([{ ...oneDay, limit: 25 }]);
    expect(shrink({ ...oneDay, limit: 25 }, tooMuch)).toBeNull();
    expect(shrink(oneDay, new MetaApiError(500, null, "x"))).toBeNull();
  });
  it("classifica erros: token/permissão encerram; limite de requisições espera mais", () => {
    expect(classify(new MetaApiError(401, { message: "expired", code: 190 }, "x"))).toBe("fatal");
    expect(classify(new MetaApiError(400, { message: "rate", code: 17 }, "x"))).toBe("rate_limit");
    expect(classify(new MetaApiError(503, null, "x"))).toBe("transient");
    expect(retryDelaySeconds("rate_limit", 0)).toBeGreaterThan(retryDelaySeconds("transient", 0));
    expect(retryDelaySeconds("transient", 99)).toBe(3600);
  });
});

describe("estado exibido", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const account = { sync_requested_at: null, last_synced_at: "2026-12-20T12:00:00Z", synced_since: null, synced_until: null };
  const run = (over: Partial<SyncLog>) => ({ status: "RUNNING", kind: "INCREMENTAL", started_at: "2026-12-21T09:00:00Z", lease_expires_at: null, next_attempt_at: null, heartbeat_at: null, finished_at: null, chunks_completed: 3, chunks_total: 20, error: null, last_error: null, diagnostic_id: "abcdef00-0000", ...over }) as SyncLog;
  const phase = (runs: SyncLog[], over = {}) => describeSync({ ...account, ...over }, runs, now).phase;

  it("execução longa que continua avançando é 'Sincronizando', não falha", () => {
    expect(phase([run({ lease_expires_at: "2026-12-21T12:01:00Z" })])).toBe("syncing");
    expect(phase([run({ kind: "HISTORICAL", lease_expires_at: "2026-12-21T12:01:00Z" })])).toBe("history");
  });
  it("nova tentativa, fila, parcial, falha e sucesso", () => {
    expect(phase([run({ next_attempt_at: "2026-12-21T12:05:00Z", last_error: "rede" })])).toBe("retry");
    expect(phase([run({})])).toBe("queued");
    expect(phase([], { sync_requested_at: "2026-12-21T11:59:00Z" })).toBe("queued");
    expect(phase([run({ status: "FAILED", error: "x" })])).toBe("partial");
    expect(phase([run({ status: "FAILED", error: "x", chunks_completed: null })])).toBe("failed");
    expect(phase([run({ status: "SUCCESS" })])).toBe("synced");
    expect(phase([])).toBe("synced");
    expect(phase([], { last_synced_at: null })).toBe("never");
  });
});
