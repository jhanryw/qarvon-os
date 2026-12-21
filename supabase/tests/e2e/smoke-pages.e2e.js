// Fumaça de todas as telas estáticas do OS com usuário ADMIN em viewport de celular: status, erro de servidor,
// boundary de erro e rolagem horizontal. Banco quase vazio: valida que as telas NÃO quebram (não os números).
const { chromium } = require("playwright-core");
const fs = require("fs");
const keys = require(process.env.E2E_DIR + "/keys.json");
const APP = process.env.E2E_APP_PORT || 3100;
const ROUTES = (process.env.E2E_ROUTES || "").split(",").filter(Boolean);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const session = { access_token: keys.user, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: "00000000-0000-4000-8000-0000000000a1", email: "owner@e2e.test", aud: "authenticated" } };
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
  let bad = 0;
  for (const r of ROUTES) {
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(String(e).slice(0, 100)));
    const resp = await p.goto(`http://127.0.0.1:${APP}${r}`, { waitUntil: "load" }).catch((e) => ({ status: () => 0, err: e }));
    await p.waitForTimeout(600);
    const text = (await p.locator("body").innerText().catch(() => "")).replace(/\n/g, " ");
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0);
    const boundary = /Algo deu errado|Application error|Unhandled|Falha ao|Não foi possível carregar/i.test(text);
    const status = resp.status();
    const flag = status >= 400 || status === 0 || errs.length || boundary || overflow > 4;
    if (flag) bad++;
    console.log(`${flag ? "ATENÇÃO" : "ok     "} ${r} http=${status} overflow=${overflow}px ${errs.length ? "pageerror=" + errs[0] : ""}${boundary ? " texto-de-erro: " + (text.match(/(Algo deu errado|Application error|Falha ao[^.|]{0,80}|Não foi possível carregar[^.|]{0,60})/i) || [""])[0] : ""}`);
    await p.close();
  }
  await b.close();
  console.log(`SMOKE: ${ROUTES.length - bad}/${ROUTES.length} sem sinal de problema`);
})().catch((e) => { console.error(e); process.exit(1); });
