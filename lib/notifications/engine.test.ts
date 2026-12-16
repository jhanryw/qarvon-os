import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, fromAlert, fromBudgetEvent, isPushEndpoint, isQuiet, payload, safePath, wantsPush } from "@/lib/notifications/engine";
import { routeForHost } from "@/lib/public-forms/host-routing";

// Dados fictícios.
describe("conteúdo e destino", () => {
  it("leva à ficha do cliente certo e deduplica por condição e dia", () => {
    expect(fromBudgetEvent({ id: "e1", kind: "LOW_1D", message: "m", clientId: "c" })).toMatchObject({ url: "/clientes/c?aba=verba", severity: "CRITICAL", dedupeKey: "budget:e1" });
    const a = { type: "PERFORMANCE_CRITICAL", contextKey: "g", message: "m", clientId: "c", day: "2026-12-16" };
    expect(fromAlert(a)).toMatchObject({ url: "/clientes/c?aba=performance", dedupeKey: "perf:c:PERFORMANCE_CRITICAL:g:2026-12-16" });
    expect(fromAlert({ ...a, type: "SYNC_FAILED" })!.dedupeKey).toBe("sync:c:2026-12-16");
    expect(fromAlert({ ...a, type: "PACE_TOO_SLOW" })).toBeNull();
  });
  it("tela bloqueada sem cliente nem valores", () => {
    const n = { id: "n", topic: "BUDGET" as const, title: "Verba acabando", body: "Cliente X: R$ 10", url: "/clientes/c?aba=verba" };
    expect(JSON.stringify(payload(n, true, 2))).not.toMatch(/Cliente X|R\$/);
    expect(payload(n, false, 2).body).toContain("Cliente X");
  });
});

describe("preferências", () => {
  const night = { ...DEFAULT_PREFERENCES, quietStart: "22:00:00", quietEnd: "07:00:00" };
  it("silêncio atravessa a meia-noite e verba crítica passa", () => {
    expect([isQuiet(night, "23:00", "SYNC", "CRITICAL"), isQuiet(night, "06:59", "SUMMARY", "INFO"), isQuiet(night, "08:00", "SUMMARY", "INFO")]).toEqual([true, true, false]);
    expect(isQuiet(night, "23:00", "BUDGET", "CRITICAL")).toBe(false);
  });
  it("categoria desligada não envia", () => {
    expect(wantsPush({ ...DEFAULT_PREFERENCES, sync: false }, "SYNC")).toBe(false);
  });
});

describe("segurança", () => {
  it("só aceita serviços de push conhecidos", () => {
    expect(["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/x"].every(isPushEndpoint)).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "https://user@fcm.googleapis.com/x", "nada"]) expect(isPushEndpoint(bad)).toBe(false);
  });
  it("redirecionamento só interno", () => {
    expect(safePath("/clientes/abc?aba=verba")).toBe("/clientes/abc?aba=verba");
    for (const bad of ["//evil.test", "/\\evil.test", "https://evil.test", "", null]) expect(safePath(bad)).toBeNull();
  });
  it("arquivos do app só no domínio administrativo", () => {
    for (const path of ["/sw.js", "/manifest.webmanifest", "/offline.html"]) {
      expect(routeForHost("os.example.test", path, "form.example.test", () => false, "calc.example.test").action).toBe("public");
      expect(routeForHost("form.example.test", path, "form.example.test", () => false, "calc.example.test").action).toBe("notfound");
      expect(routeForHost("calc.example.test", path, "form.example.test", () => false, "calc.example.test").action).toBe("notfound");
    }
  });
});

describe("service worker", () => {
  it("só guarda a tela de sem conexão", async () => {
    const { readFileSync } = await import("node:fs");
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw.match(/cache\.(add|addAll|put)\(/g)).toEqual(["cache.add("]);
    expect(sw).toContain('const OFFLINE = "/offline.html"');
  });
});

describe("resumo diário", () => {
  it("não esconde gasto sem resultado atrás de zero críticos", async () => {
    const { fromReport } = await import("@/lib/notifications/engine");
    const body = fromReport({ date: "2026-12-16", monitored: 2, critical: 0, noResult: 1, below: 0, insufficient: 2, budgetAccounts: null }).body;
    expect(body).toContain("0 crítico(s) · 1 modelo(s) com gasto sem resultado");
  });
});
