// Editor logado: criar formulário (slug sugerido a partir do nome), validar bloqueios, publicar, abrir o link anonimamente.
// Autenticação: stub mínimo de /auth/v1/user (proxy.js) + cookie de sessão com JWT HS256 local. Simulado: GoTrue.
const { chromium } = require("playwright-core");
const { execSync } = require("child_process");
const keys = require(process.env.E2E_DIR + "/keys.json");
const PSQL = (q) => execSync(`psql -h ${process.env.E2E_DIR} -p ${process.env.E2E_PG_PORT} -U postgres -d e2e -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = []; const check = (n, c) => { ok.push([n, !!c]); console.log((c ? "PASS " : "FAIL ") + n); };
const APP = process.env.E2E_APP_PORT || 3100;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const session = { access_token: keys.user, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: "00000000-0000-0000-0000-0000000000a1", email: "owner@e2e.test", aud: "authenticated" } };
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${APP}/forms`);
  check("editor logado abre /forms", /Formulários|Nome interno/i.test(await p.locator("body").innerText()));
  await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500); // hidratação (dev)
  await p.getByPlaceholder("Ex.: Captação ...").pressSequentially("Cirurgia Refrativa", { delay: 20 });
  check("slug sugerido a partir do nome", (await p.getByPlaceholder("meu-formulario").inputValue()) === "cirurgia-refrativa");
  await p.getByRole("button", { name: "Criar formulário" }).click();
  await p.waitForURL(/\/forms\/[0-9a-f-]{36}/, { timeout: 20000 });
  check("formulário criado como rascunho", PSQL("select status from public_forms where slug='cirurgia-refrativa'") === "DRAFT");
  await p.getByRole("button", { name: "Publicar" }).first().click();
  await p.waitForSelector("text=/Publicado\\. Link/", { timeout: 20000 }).catch(() => {});
  const msg = await p.locator("[role=status]").first().innerText().catch(() => "");
  console.log("MSG:", msg.slice(0, 160));
  check("publicado, com link canônico /f/{slug}", /\/f\/cirurgia-refrativa/.test(msg) && PSQL("select status from public_forms where slug='cirurgia-refrativa'") === "PUBLISHED");
  const anon = await (await b.newContext()).newPage();
  await anon.goto(`http://localhost:${APP}/f/cirurgia-refrativa`);
  check("link público abre anonimamente", /Começar|Cirurgia|Qarvon/i.test(await anon.locator("body").innerText()));
  await b.close();
  if (ok.some(([, v]) => !v)) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
