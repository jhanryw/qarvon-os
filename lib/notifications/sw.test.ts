// @vitest-environment node
// Executa o public/sw.js real em um contexto isolado: conteúdo exibido e destino do toque.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const ORIGIN = "https://os.example.test";
function load(windows: Array<{ url: string }>) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const list = windows.map((w) => ({ url: w.url, focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) }));
  const openWindow = vi.fn(async () => undefined);
  const showNotification = vi.fn(async () => undefined);
  const self = {
    addEventListener: (name: string, fn: (event: unknown) => void) => { listeners[name] = fn; },
    location: { origin: ORIGIN }, navigator: {}, registration: { showNotification },
    clients: { matchAll: async () => list, openWindow, claim: async () => undefined }, skipWaiting: async () => undefined,
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, caches: {}, Request, Promise });
  async function emit(name: string, event: Record<string, unknown>) {
    let done: Promise<unknown> = Promise.resolve();
    listeners[name]({ ...event, waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
  }
  const click = (url: unknown) => emit("notificationclick", { notification: { data: { url }, close: vi.fn() } });
  return { emit, click, list, openWindow, showNotification };
}

describe("service worker", () => {
  it("mostra título e texto do aviso e guarda o destino", async () => {
    const sw = load([]);
    await sw.emit("push", { data: { json: () => ({ title: "Novo lead qualificado", body: "Maria — Form.", url: "/crm?lead=1", tag: "t" }) } });
    expect(sw.showNotification).toHaveBeenCalledWith("Novo lead qualificado", expect.objectContaining({ body: "Maria — Form.", tag: "t", data: { url: "/crm?lead=1" } }));
  });
  it("reaproveita a janela do OS aberta, ignorando páginas públicas", async () => {
    const sw = load([{ url: `${ORIGIN}/agendar/x` }, { url: `${ORIGIN}/dashboard` }]);
    await sw.click("/crm?lead=1");
    expect(sw.list[1].navigate).toHaveBeenCalledWith(`${ORIGIN}/crm?lead=1`);
    expect(sw.list[0].navigate).not.toHaveBeenCalled();
    expect(sw.openWindow).not.toHaveBeenCalled();
  });
  it("app fechado: abre direto no lead", async () => {
    const sw = load([]);
    await sw.click("/crm?lead=1");
    expect(sw.openWindow).toHaveBeenCalledWith(`${ORIGIN}/crm?lead=1`);
  });
  it("nunca navega para fora do domínio", async () => {
    const sw = load([]);
    await sw.click("//evil.test/x");
    expect(sw.openWindow).toHaveBeenCalledWith(`${ORIGIN}/notificacoes`);
  });
});
