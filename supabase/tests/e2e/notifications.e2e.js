// Telas do motor de avisos: salvar configuração do cliente, ver e copiar o relatório, simular. Celular.
const { chromium } = require("playwright-core");
const { PSQL, check, finish, session } = require("./browser-helpers");
const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const ORG = "00000000-0000-0000-0000-000000000001";
const C = "00000000-0000-4000-8000-00000000c901", A = "00000000-0000-4000-8000-00000000c902", CP = "00000000-0000-4000-8000-00000000c903", S = "00000000-0000-4000-8000-00000000c904";

(async () => {
  PSQL(`insert into public.clients (id, organization_id, trade_name, status) values ('${C}','${ORG}','Cliente Avisos','ACTIVE');
    insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values ('${A}','${ORG}','${C}','777000','Conta','BRL','America/Fortaleza','ACTIVE');
    insert into public.campaigns (id, organization_id, ad_account_id, meta_id, name, status) values ('${CP}','${ORG}','${A}','c-av','C','ACTIVE');
    insert into public.ad_sets (id, organization_id, ad_account_id, campaign_id, meta_id, name, status, optimization_goal) values ('${S}','${ORG}','${A}','${CP}','s-av','S','ACTIVE','CONVERSATIONS');
    insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend, impressions, clicks, link_clicks, conversations_started)
      select '${ORG}','${A}', t.type, t.id::uuid, current_date - i, 'BRL', 100, 10000, 200, 100, case when i = 1 then 5 else 10 end from generate_series(1, 20) i, (values ('AD_SET','${S}'), ('AD_ACCOUNT','${A}')) t(type, id);
    insert into public.client_daily_reports (organization_id, client_id, report_date, simulated, push_body, internal_text, full_text) values ('${ORG}','${C}', current_date - 1, true, 'p', 'INTERNO DE TESTE', 'RELATORIO DE TESTE')`);
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await ctx.addCookies(session());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto(`${APP}/clientes/${C}?aba=notificacoes`);
  await page.getByText("Relatório para compartilhar no WhatsApp").waitFor();
  check("relatório aparece com botão de copiar", (await page.getByText("RELATORIO DE TESTE").isVisible()) && (await page.getByRole("button", { name: "Copiar para o WhatsApp" }).isVisible()));
  await page.locator('select[name="DAILY_REPORT"]').selectOption("SIMULATION");
  await page.locator('input[name="limit_cost"]').fill("12,5");
  await page.locator('input[name="objectives"][value="CONVERSATIONS"]').check();
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.getByText("Configuração do cliente salva.").waitFor();
  const config = JSON.parse(PSQL(`select config from public.client_notification_settings where client_id = '${C}'`));
  check("configuração gravada com vírgula decimal", config.types.DAILY_REPORT === "SIMULATION" && config.limits.cost === 12.5 && config.objectives[0] === "CONVERSATIONS" && config.indicators === undefined, JSON.stringify(config));
  check("aba do cliente cabe no celular", (await overflow()) <= 4);

  await page.goto(`${APP}/configuracoes/notificacoes`);
  await page.locator('input[name="max_CONVERSATIONS"]').fill("15");
  await page.locator('input[name="org_summary"]').uncheck();
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.getByText("Configuração salva.").waitFor();
  check("padrão da agência gravado", PSQL(`select config->'maxCost'->>'CONVERSATIONS' from public.notification_settings`) === "15");
  check("resumo geral desativado", PSQL(`select config->>'orgSummary' from public.notification_settings`) === "false");
  check("padrão externo sem saldo nem meta", PSQL(`select (config->'shareIndicators') ?| array['balance','autonomy','goal'] from public.notification_settings`) === "f");

  await page.goto(`${APP}/configuracoes/notificacoes/simulacao?dias=7`);
  const summary = page.getByText(/\d+ notificações de \d/);
  await summary.waitFor();
  check("simulação mostra o que teria sido enviado", /^[1-9]\d* notificações/.test(await summary.innerText()), await summary.innerText());
  await page.locator('select[name="cliente"]').selectOption(C);
  await page.locator('select[name="tipo"]').selectOption("COST_UP");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.waitForURL(/tipo=COST_UP/);
  await summary.waitFor();
  await page.locator("details > summary").first().click();
  await page.getByText("Comparações e valores").first().click();
  check("filtros, push e comparações", (await page.getByText(/Cliente Avisos \| Custo por conversa aumentou/).first().isVisible()) && (await page.getByText(/passou do limite/).first().isVisible()));
  check("simulação não grava", PSQL(`select count(*) from public.notification_occurrences where client_id = '${C}'`) === "0");
  check("simulação cabe no celular", (await overflow()) <= 4);
  await page.screenshot({ path: `${process.env.E2E_DIR}/simulacao.png`, fullPage: true });
  check("sem erro no navegador", errors.length === 0, errors.join(" | "));
  await page.screenshot({ path: `${process.env.E2E_DIR}/simulacao.png` });
  await page.goto(`${APP}/clientes/${C}?aba=notificacoes`);
  await page.getByText("Relatório para compartilhar no WhatsApp").waitFor();
  await page.screenshot({ path: `${process.env.E2E_DIR}/aba-cliente.png`, fullPage: true });
  // teste com dados reais: o aparelho é fictício e a suíte não tem chaves VAPID, então o envio em si não sai
  const USER = "00000000-0000-4000-8000-0000000000a1";
  // sincronização concluída "hoje, ao meio-dia" no fuso da conta, para o relatório de ontem valer a qualquer hora do teste
  const offset = new Date().getUTCHours() - 12;
  PSQL(`update public.ad_accounts set last_synced_at = now(), timezone = 'Etc/GMT${offset >= 0 ? "+" : ""}${offset}' where id = '${A}';
    insert into public.sync_log (organization_id, ad_account_id, status, started_at, finished_at) values ('${ORG}','${A}','SUCCESS', now() - interval '1 minute', now())`);
  PSQL(`insert into public.push_subscriptions (organization_id, profile_id, endpoint, p256dh, auth) values ('${ORG}','${USER}','https://fcm.googleapis.com/fcm/send/tela','k','a')`);
  await page.goto(`${APP}/notificacoes`);
  await page.locator('select[name="client_id"]').selectOption(C);
  await page.getByRole("button", { name: "Enviar teste" }).click();
  const result = page.getByRole("status").filter({ hasText: "Cliente Avisos | Relatório diário" });
  await result.waitFor();
  check("teste mostra o título e o corpo que vão para o aparelho", /R\$\s100,00 investidos · 5 conversas/.test(await result.innerText()), await result.innerText());
  PSQL(`insert into public.notification_preferences (profile_id, organization_id, hide_details) values ('${USER}','${ORG}',true) on conflict (profile_id) do update set hide_details = true`);
  await page.reload();
  check("aviso de que a preferência está ocultando os dados", await page.getByText("Seus pushes estão chegando sem o nome do cliente").isVisible());
  check("tela de avisos cabe no celular", (await overflow()) <= 4);
  PSQL(`delete from public.notification_preferences where profile_id = '${USER}'; delete from public.push_subscriptions where endpoint like '%/tela'`);
  await browser.close();
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
