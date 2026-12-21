// Utilidades comuns dos E2E de navegador. Simulado: GoTrue (proxy.js stuba /auth/v1/user; sessão = cookie com JWT HS256 local).
const { chromium } = require("playwright-core");
const { execSync } = require("child_process");
const keys = require(process.env.E2E_DIR + "/keys.json");
const APP = process.env.E2E_APP_PORT || 3100;
const results = [];
const PSQL = (q) => execSync(`psql -h ${process.env.E2E_DIR} -p ${process.env.E2E_PG_PORT} -U postgres -d e2e -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const check = (name, cond, extra) => { results.push([name, !!cond]); console.log((cond ? "PASS " : "FAIL ") + name + (!cond && extra ? "  → " + extra : "")); };
async function launch() {
  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const newContext = b.newContext.bind(b); // o Pixel do navegador nunca fala com a Meta real nos testes
  b.newContext = async (o) => { const c = await newContext(o); await c.route(/facebook\.(com|net)/, (r) => r.abort()); return c; };
  return b;
}
async function adminContext(b, viewport = { width: 1280, height: 900 }) {
  const ctx = await b.newContext({ viewport });
  const session = { access_token: keys.user, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: "00000000-0000-4000-8000-0000000000a1", email: "owner@e2e.test", aud: "authenticated" } };
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
  return ctx;
}
// Página logada: registra erros de console/página e detecta a tela genérica de erro do OS.
async function openPage(ctx, path) {
  const p = await ctx.newPage(); p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e).slice(0, 200)));
  await p.goto(`http://127.0.0.1:${APP}${path}`, { waitUntil: "load" });
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(800); // hidratação
  return p;
}
const errorScreen = async (p) => /Não foi possível carregar esta página|falha inesperada|Application error/i.test(await p.locator("body").innerText().catch(() => ""));
const finish = async (b) => { await b.close(); if (results.some(([, v]) => !v)) { console.log(`FALHAS: ${results.filter(([, v]) => !v).length}`); process.exit(1); } };
module.exports = { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish, results };
