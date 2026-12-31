// Qarvon Connect no navegador: telas, travas de envio, webhook assinado, atendimento e API externa. Graph simulada.
/* eslint-disable @typescript-eslint/no-require-imports */
const crypto = require("crypto");
const { chromium } = require("playwright-core");
const { PSQL, check, finish, session } = require("./browser-helpers");
const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const KEY = "e2e-connect-key-not-a-secret-0123456789";
const SHOTS = `${process.env.E2E_DIR}/shots`;

function encrypt(plain, context) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", crypto.createHash("sha256").update(KEY).digest(), iv);
  c.setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), data]).toString("base64")}`;
}
const webhook = (body, secret = "e2e-app-secret") => fetch(`${APP}/api/connect/webhooks/meta`, {
  method: "POST", body, headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}` },
});
const until = async (fn) => { for (let i = 0; i < 40; i++) { if (fn()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

(async () => {
  require("fs").mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(session());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  const flash = async () => (await page.locator('[role="status"], [role="alert"]').first().innerText({ timeout: 15000 }).catch(() => ""));
  const submit = async (button) => { await Promise.all([page.waitForURL(/[?&](ok|erro)=/, { timeout: 15000 }), button.click()]); return flash(); };

  await page.goto(`${APP}/connect`);
  await page.getByLabel("Nome (opcional se houver cliente)").fill("Associação E2E");
  await page.getByRole("button", { name: "Criar empresa" }).click();
  await page.waitForURL(/\/connect\/[0-9a-f-]{36}$/);
  const company = page.url().split("/").pop();
  check("cria empresa", !!company);
  check("empresa nasce travada e em modo de teste", PSQL(`select sending_enabled, test_mode from connect_companies where id='${company}'`) === "f|t");
  const C = `${APP}/connect/${company}`;

  // Conexão e número como o Embedded Signup gravaria (o popup da Meta não é simulável no navegador).
  const org = "00000000-0000-0000-0000-000000000001";
  const connection = crypto.randomUUID(), number = crypto.randomUUID();
  PSQL(`insert into connect_connections (id, organization_id, company_id, waba_id, name, status) values ('${connection}','${org}','${company}','111','Conta E2E','CONNECTED')`);
  PSQL(`insert into connect_connection_secrets (connection_id, company_id, token_encrypted) values ('${connection}','${company}','${encrypt("token-e2e", `token:${company}:${connection}`)}')`);
  PSQL(`insert into connect_numbers (id, organization_id, company_id, connection_id, phone_number_id, display_phone_number, status) values ('${number}','${org}','${company}','${connection}','222','+55 11 4000-0000','ACTIVE')`);

  await page.goto(`${C}/conexoes`);
  check("tela de conexões mostra número e botão de cadastro", (await page.getByText("+55 11 4000-0000").count()) > 0 && (await page.getByRole("button", { name: "Conectar ou reconectar" }).isEnabled()));
  await shot("conexoes");

  await page.goto(`${C}/contatos`);
  await page.getByLabel("Arquivo CSV").setInputFiles({ name: "c.csv", mimeType: "text/csv", buffer: Buffer.from("telefone,nome,tags\n11988887777,Maria E2E,vip\nabc,Sem Fone,\n") });
  await page.getByText("1 válidos").waitFor({ timeout: 15000 });
  check("prévia do CSV separa linha inválida", (await page.getByText("1 com erro").count()) > 0);
  check("importa", /1 novos/.test(await submit(page.getByRole("button", { name: /^Importar \d/ }))));
  check("importação sem marcar não autoriza marketing", PSQL(`select consent_marketing from connect_contacts where company_id='${company}' and name='Maria E2E'`) === "f");
  await shot("contatos");

  await page.goto(`${C}/segmentos`);
  await page.locator('input[name="name"]').fill("VIPs");
  await page.getByLabel("Valor").fill("vip");
  check("segmento conta contatos e elegíveis", /1 contatos, 0 elegíveis/.test(await submit(page.getByRole("button", { name: "Salvar e contar" }))));

  await page.goto(`${C}/automacoes`);
  await page.getByLabel("Nome do fluxo").fill("Boas-vindas E2E");
  check("automação salva", /desativado/.test(await submit(page.getByRole("button", { name: "Salvar desativado" }))));
  check("nasce desligada", PSQL(`select active from connect_automations where company_id='${company}'`) === "f");
  await shot("automacoes");

  // Webhook público (sem sessão)
  const verify = await fetch(`${APP}/api/connect/webhooks/meta?hub.mode=subscribe&hub.verify_token=e2e-verify&hub.challenge=123`);
  check("verificação GET do webhook", verify.status === 200 && (await verify.text()) === "123");
  check("verify token errado é recusado", (await fetch(`${APP}/api/connect/webhooks/meta?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1`)).status === 403);
  const inbound = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "111", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "222" }, contacts: [{ wa_id: "5511988887777", profile: { name: "Maria" } }], messages: [{ from: "5511988887777", id: "wamid.in.1", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Quero saber da minha proteção" } }] } }] }] });
  check("assinatura inválida é recusada", (await webhook(inbound, "errado")).status === 401);
  check("webhook assinado é aceito", (await webhook(inbound)).status === 200);
  await webhook(inbound);
  check("mensagem processada sem duplicar", await until(() => PSQL(`select count(*) from connect_messages where company_id='${company}' and wamid='wamid.in.1'`) === "1"));

  await page.goto(`${C}/conversas`);
  await page.getByRole("link", { name: /Maria E2E/ }).click();
  await page.getByText("Janela de 24 h aberta").waitFor();
  await page.getByLabel("Mensagem").fill("Olá, Maria!");
  const blocked = await submit(page.getByRole("button", { name: "Enviar" }));
  check("envio bloqueado com envios desativados", /desativad/i.test(blocked), blocked);

  await page.goto(`${C}/ajustes`);
  await page.getByLabel("Envios ativados").check();
  await page.getByLabel(/Destinatários de teste/).fill("+5511988887777");
  check("salva travas", /Salvo/.test(await submit(page.getByRole("button", { name: "Salvar" }))));
  await shot("ajustes");

  await page.goto(`${C}/conversas`);
  await page.getByRole("link", { name: /Maria E2E/ }).click();
  await page.getByLabel("Mensagem").fill("Olá, Maria!");
  const sent = await submit(page.getByRole("button", { name: "Enviar" }));
  check("resposta aceita para destinatário de teste", /Enviada/.test(sent), sent);
  await shot("conversas");

  await page.goto(`${C}/integracoes`);
  await page.getByLabel("Nome da chave (ex.: n8n)").fill("n8n");
  await page.getByLabel("contacts:write").check();
  await page.getByRole("button", { name: "Gerar chave" }).click();
  const apiKey = await page.locator("code", { hasText: /^qc_/ }).filter({ hasNotText: "…" }).innerText({ timeout: 15000 });
  const api = (path, body, key = apiKey) => fetch(`${APP}/api/connect/v1/${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  check("API cria contato com a chave", (await api("contacts", { phone: "+5511977776666", name: "Via API" })).status < 300);
  check("API recusa chave inválida", (await api("contacts", { phone: "+5511977776666" }, "qc_invalida")).status === 401);
  check("API respeita escopo", (await api("events", { type: "sale.created", contact: { phone: "+5511977776666" } })).status === 403);
  check("job sem segredo é recusado", (await fetch(`${APP}/api/jobs/connect`, { method: "POST" })).status === 401);

  await page.goto(C);
  await page.getByText("Aceitas pela Meta").waitFor();
  await shot("painel");
  await page.goto(`${C}/templates`); await shot("templates");
  await page.goto(`${C}/campanhas`); await shot("campanhas");
  check("exportação autenticada", (await page.request.get(`${APP}/api/connect/export?company=${company}`)).status() === 200);
  check("exportação sem sessão não vaza", !(await (await fetch(`${APP}/api/connect/export?company=${company}`, { redirect: "manual" })).text()).includes("Maria"));
  await page.goto(`${APP}/configuracoes/integracoes/whatsapp`);
  check("rota antiga redireciona para o Connect", new URL(page.url()).pathname === "/connect");

  await page.setViewportSize({ width: 390, height: 800 });
  for (const route of ["", "/conversas", "/contatos", "/campanhas", "/automacoes", "/templates", "/conexoes", "/integracoes", "/ajustes", "/segmentos"]) {
    await page.goto(C + route);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`celular sem rolagem lateral ${route || "/painel"}`, overflow <= 4, `${overflow}px`);
  }
  check("sem erros de página", errors.length === 0, errors[0]);
  await browser.close();
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
