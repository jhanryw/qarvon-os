// Exclusão pela interface: serviço contratado, tarefa de produção, conta de anúncios e aditivo (aplicado e não aplicado).
const { PSQL, check, launch, adminContext, openPage, finish } = require("./lib");
const O = "00000000-0000-0000-0000-000000000001";
const body = async (p) => (await p.locator("body").innerText()).replace(/\n/g, " | ");
const dialog = (p) => p.getByRole("alertdialog");
const ready = async (p) => { await dialog(p).getByRole("button", { name: /Confirmar (exclusão|cancelamento)/ }).waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300); };
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 300)); } };
(async () => {
  const b = await launch(); const ctx = await adminContext(b);
  const C = "50000000-0000-4000-8000-0000000000f1", S = "51000000-0000-4000-8000-0000000000f1", SV = "52000000-0000-4000-8000-0000000000f1", K = "53000000-0000-4000-8000-0000000000f1";
  PSQL(`insert into clients (id, organization_id, trade_name) values ('${C}','${O}','Cliente Entidades E2E')`);
  PSQL(`insert into service_types (id, organization_id, name) values ('${S}','${O}','Serviço Entidades E2E')`);
  PSQL(`insert into client_services (id, organization_id, client_id, service_type_id, billing_type, amount, starts_at) values ('${SV}','${O}','${C}','${S}','RECURRING',1800,current_date)`);
  PSQL(`insert into client_service_events (organization_id, client_id, client_service_id, action, effective_on) values ('${O}','${C}','${SV}','AMOUNT_CHANGED',current_date)`);
  PSQL(`insert into contracts (id, organization_id, client_id, title, billing_type, monthly_value, status) values ('${K}','${O}','${C}','Contrato Entidades E2E','RECURRING',1800,'ACTIVE')`);
  PSQL(`insert into contract_services (organization_id, contract_id, client_service_id) values ('${O}','${K}','${SV}')`);

  await section("serviço contratado", async () => {
    const p = await openPage(ctx, `/clientes/${C}`);
    await p.locator("tr", { hasText: "Serviço Entidades E2E" }).getByRole("button", { name: "Excluir" }).click(); await ready(p);
    const t = await body(p);
    check("serviço: prévia mostra histórico, vínculo com contrato (contrato mantido) e valor 1.800,00", /Histórico do serviço/.test(t) && /Vínculos com contratos/.test(t) && /1\.800,00/.test(t) && /MRR/.test(t), t.slice(-600));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("serviço: excluído com histórico e vínculo; contrato e cliente preservados (banco)", PSQL(`select (select count(*) from client_services where id='${SV}')||'/'||(select count(*) from client_service_events where client_service_id='${SV}')||'/'||(select count(*) from contract_services where client_service_id='${SV}')||'/'||(select count(*) from contracts where id='${K}')||'/'||(select count(*) from clients where id='${C}')`) === "0/0/0/1/1");
    check("serviço: some da tela imediatamente + sucesso", !/Serviço Entidades E2E/.test(await body(p)) && /excluído com sucesso/i.test(await body(p)));
    await p.close();
  });

  await section("aditivos", async () => {
    PSQL(`insert into contract_amendments (id, organization_id, contract_id, number, kind, effective_on, description) values ('57000000-0000-4000-8000-0000000000f1','${O}','${K}',1,'AMOUNT_CHANGE',current_date+30,'aditivo pendente E2E')`);
    PSQL(`insert into contract_amendments (id, organization_id, contract_id, number, kind, effective_on, description, applied_at) values ('57000000-0000-4000-8000-0000000000f2','${O}','${K}',2,'AMOUNT_CHANGE',current_date,'aditivo aplicado E2E',now())`);
    const p = await openPage(ctx, `/contratos/${K}`);
    await p.locator("li", { hasText: "aditivo aplicado E2E" }).getByRole("button", { name: "Excluir aditivo" }).click(); await p.waitForTimeout(1500);
    const t = await body(p);
    check("aditivo aplicado: tela explica que exige novo aditivo e NÃO oferece confirmar", /novo aditivo/.test(t) && (await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).count()) === 0, t.slice(-300));
    await dialog(p).getByRole("button", { name: "Cancelar" }).click();
    check("aditivo aplicado: permanece no banco", PSQL(`select count(*) from contract_amendments where id='57000000-0000-4000-8000-0000000000f2'`) === "1");
    await p.locator("li", { hasText: "aditivo pendente E2E" }).getByRole("button", { name: "Excluir aditivo" }).click({ timeout: 8000 }); await ready(p);
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click({ timeout: 8000 }); await p.waitForTimeout(3000);
    check("aditivo não aplicado: excluído (banco); aplicado e contrato intactos", PSQL(`select (select count(*) from contract_amendments where id='57000000-0000-4000-8000-0000000000f1')||'/'||(select count(*) from contract_amendments where id='57000000-0000-4000-8000-0000000000f2')||'/'||(select count(*) from contracts where id='${K}')`) === "0/1/1");
    check("aditivo: lista atualizada sem recarregar", !/aditivo pendente E2E/.test(await body(p)) && /aditivo aplicado E2E/.test(await body(p)));
    await p.close();
  });

  await section("tarefa de produção", async () => {
    const T = "58000000-0000-4000-8000-0000000000f1", ST = PSQL(`select id from production_stages where organization_id='${O}' order by position limit 1`);
    PSQL(`insert into production_tasks (id, organization_id, client_id, stage_id, title) values ('${T}','${O}','${C}','${ST}','Tarefa Entidades E2E')`);
    PSQL(`insert into production_task_comments (organization_id, task_id, author_profile_id, body) values ('${O}','${T}','00000000-0000-4000-8000-0000000000a1','comentário e2e')`);
    const p = await openPage(ctx, `/producao/${C}`);
    await p.getByText("Tarefa Entidades E2E").first().click(); await p.waitForTimeout(1200);
    await p.getByRole("button", { name: "Excluir", exact: true }).first().click(); await ready(p);
    const t = await body(p);
    check("tarefa: prévia mostra comentários", /1 × Comentários/.test(t), t.slice(-400));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("tarefa: excluída com comentários (banco); cliente preservado", PSQL(`select (select count(*) from production_tasks where id='${T}')||'/'||(select count(*) from production_task_comments where task_id='${T}')||'/'||(select count(*) from clients where id='${C}')`) === "0/0/1");
    check("tarefa: some do quadro sem recarregar", !/Tarefa Entidades E2E/.test(await body(p)), (await body(p)).slice(0, 200));
    await p.close();
  });

  await section("conta de anúncios", async () => {
    const A = "56000000-0000-4000-8000-0000000000f1";
    PSQL(`insert into ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values ('${A}','${O}','${C}','act_f1','Conta Ads Entidades E2E','BRL','America/Sao_Paulo','ACTIVE')`);
    PSQL(`insert into ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend) values ('${O}','${A}','AD_ACCOUNT','${A}',current_date-1,'BRL',25),('${O}','${A}','AD_ACCOUNT','${A}',current_date-2,'BRL',15)`);
    PSQL(`insert into sync_log (organization_id, ad_account_id, status, finished_at) values ('${O}','${A}','SUCCESS', now())`);
    const p = await openPage(ctx, "/configuracoes/integracoes/meta-marketing");
    await p.locator("tr", { hasText: "Conta Ads Entidades E2E" }).getByRole("button", { name: "Excluir conta definitivamente" }).click(); await ready(p);
    const t = await body(p);
    check("conta de anúncios: prévia mostra 2 métricas com gasto 40,00 e registros de sincronização", /2 × Métricas diárias.*40,00/.test(t) && /Registros de sincronização/.test(t), t.slice(-500));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("conta de anúncios: excluída com métricas e logs (banco); cliente preservado", PSQL(`select (select count(*) from ad_accounts where id='${A}')||'/'||(select count(*) from ad_metrics_daily where ad_account_id='${A}')||'/'||(select count(*) from sync_log where ad_account_id='${A}')||'/'||(select count(*) from clients where id='${C}')`) === "0/0/0/1");
    check("conta de anúncios: some da lista sem recarregar", !/Conta Ads Entidades E2E/.test(await body(p)));
    await p.close();
  });
  check("auditoria: 4 operações concluídas registradas", Number(PSQL(`select count(*) from deletion_audit where status='COMPLETED' and entity_type in ('client_service','amendment','production_task','ad_account')`)) >= 4);
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
