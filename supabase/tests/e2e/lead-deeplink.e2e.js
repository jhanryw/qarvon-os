// Destino do aviso de lead: abre o lead certo (mesmo fora da 1ª página), com sessão expirada vai ao login
// preservando o destino, e lead excluído/inexistente mostra mensagem.
const path = require("path"), fs = require("fs");
const { chromium } = require("playwright-core");
const { PSQL, check, finish, session } = require("./browser-helpers");
const APP = process.env.E2E_APP_PORT || 3100, BASE = `http://127.0.0.1:${APP}`;
const OUT = process.env.E2E_SHOTS || path.join(__dirname, "../../../artifacts/agendamento");

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const O = "00000000-0000-0000-0000-000000000001";
  PSQL(`insert into public.lead_sources (organization_id, name, active) values ('${O}','E2E link', true) on conflict (organization_id, name) do nothing`);
  const create = (name, phone) => PSQL(`select (public._create_lead_with_pipeline_core('${O}', (select id from public.lead_sources where organization_id='${O}' and name='E2E link'), null, null, jsonb_build_object('name','${name}','whatsapp','${phone}'))).id`);
  const target = create("Lead Do Aviso", "+5585977770000");
  for (let i = 0; i < 22; i++) create(`Outro ${i}`, `+55859777701${String(i).padStart(2, "0")}`);

  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const anon = await (await b.newContext()).newPage();
  await anon.goto(`${BASE}/crm?lead=${target}`);
  const login = new URL(anon.url());
  check("sessão expirada: login preservando o destino", login.pathname === "/login" && login.searchParams.get("next") === `/crm?lead=${target}`, anon.url());
  check("o formulário de login leva o destino adiante", (await anon.locator('input[name="next"]').inputValue().catch(() => "")) === `/crm?lead=${target}`);

  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(session());
  const p = await ctx.newPage(); // equivale ao app fechado: carga completa direto no destino
  await p.goto(`${BASE}/crm?lead=${target}`);
  await p.getByText("Editar lead").waitFor({ timeout: 20000 });
  await p.locator('input[name="name"]').waitFor({ timeout: 20000 });
  check("abre o drawer do lead certo (fora da 1ª página)", (await p.locator('input[name="name"]').inputValue()) === "Lead Do Aviso");
  await p.screenshot({ path: path.join(OUT, "10-crm-link-direto.png") });
  await p.getByRole("button", { name: /Fechar/ }).first().click().catch(() => p.keyboard.press("Escape"));
  await p.waitForURL((u) => !u.searchParams.has("lead"), { timeout: 10000 }).catch(() => {});
  check("fechar limpa o endereço", !p.url().includes("lead="), p.url());

  // aviso antigo, já entregue: o lead é excluído pelo fluxo do próprio sistema e o mesmo endereço é aberto
  await p.goto(`${BASE}/crm?lead=${target}`);
  await p.getByRole("button", { name: /Excluir lead/i }).first().click();
  await p.getByRole("alertdialog").getByRole("button", { name: "Confirmar exclusão" }).click({ timeout: 15000 });
  await p.waitForTimeout(3000);
  check("lead excluído pelo fluxo do sistema", PSQL(`select count(*) from public.leads where id='${target}'`) === "0");

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  for (const [label, id] of [["aviso antigo de lead excluído", target], ["lead inexistente", "00000000-0000-4000-8000-00000000dead"]]) {
    await p.goto(`${BASE}/crm?lead=${id}`);
    await p.getByText(/Lead não encontrado/).waitFor({ timeout: 20000 }).catch(() => {});
    check(`${label}: mensagem adequada, sem erro`, /Ele pode ter sido excluído/.test(await p.locator("body").innerText()) && errors.length === 0, errors.join(";"));
  }
  await b.close();
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
