import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, fromAlert, fromBooking, fromBudgetEvent, fromLead, fromReturningLead, isPushEndpoint, isQuiet, meetingWhen, payload, safePath, wantsPush } from "@/lib/notifications/engine";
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
    expect(JSON.stringify(payload(n, { hideDetails: true, leadName: true }, 2))).not.toMatch(/Cliente X|R\$/);
    expect(payload(n, { hideDetails: false, leadName: true }, 2).body).toContain("Cliente X");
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

describe("avisos comerciais", () => {
  const lead = { leadId: "l1", name: "Maria Souza", formName: "Cirurgia Plástica", qualification: "qualified" as const };
  it("título pela qualificação, nome e formulário, sem telefone, e destino no lead", () => {
    expect(fromLead(lead)).toMatchObject({ title: "Novo lead qualificado", body: "Maria Souza — Cirurgia Plástica.", url: "/crm?lead=l1", dedupeKey: "lead:l1" });
    expect(fromLead({ ...lead, qualification: "disqualified" }).title).toBe("Novo lead desqualificado");
    expect(fromLead({ ...lead, qualification: "pending" }).title).toBe("Novo lead recebido");
  });
  it("preferência esconde o nome do lead, mas o título continua específico", () => {
    const c = fromLead(lead);
    const row = { id: "n", topic: c.topic, title: c.title, body: c.body, public_body: c.publicBody, url: c.url };
    expect(payload(row, { hideDetails: true, leadName: true }, 1).body).toBe("Maria Souza — Cirurgia Plástica.");
    const hidden = payload(row, { hideDetails: false, leadName: false }, 1);
    expect(hidden.title).toBe("Novo lead qualificado");
    expect(JSON.stringify(hidden)).not.toContain("Maria");
  });
  it("recontato tem título próprio, uma chave por submissão e respeita a privacidade", () => {
    const c = fromReturningLead({ leadId: "l1", name: "Maria Souza", formName: "Cirurgia Plástica", dedupeKey: "lead-return:s2" });
    expect(c).toMatchObject({ title: "Lead demonstrou interesse novamente", body: "Maria Souza — Cirurgia Plástica.", url: "/crm?lead=l1", dedupeKey: "lead-return:s2" });
    const hidden = payload({ id: "n", topic: c.topic, title: c.title, body: c.body, public_body: c.publicBody, url: c.url }, { hideDetails: true, leadName: false }, 1);
    expect(JSON.stringify(hidden)).not.toContain("Maria");
  });
  it("reunião com data relativa no fuso do agendamento", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    expect(meetingWhen("2026-12-22T13:00:00Z", "America/Sao_Paulo", now)).toBe("amanhã, às 10h");
    expect(meetingWhen("2026-12-21T17:30:00Z", "America/Sao_Paulo", now)).toBe("hoje, às 14h30");
    expect(meetingWhen("2027-01-04T12:00:00Z", "America/Sao_Paulo", now)).toBe("04/01, às 9h");
    expect(fromBooking({ kind: "BOOKING_CREATED", bookingId: "b", typeName: "Análise Estratégica", when: "amanhã, às 10h", dedupeKey: "k" }))
      .toMatchObject({ title: "Nova reunião agendada", body: "Análise Estratégica — reunião confirmada para amanhã, às 10h.", url: "/agenda/agendamentos?id=b" });
  });
});
