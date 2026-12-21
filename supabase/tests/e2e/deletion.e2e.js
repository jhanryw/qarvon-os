// Exclusão controlada pela interface: prévia de impacto, confirmação, tratamento automático das dependências, auditoria,
// permissões, isolamento entre organizações, reversão atômica e falha de integração externa. Dados 100% de teste.
const crypto = require("crypto");
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const O = "00000000-0000-0000-0000-000000000001", O2 = "00000000-0000-0000-0000-0000000000b2";
const U_ADMIN = "00000000-0000-4000-8000-0000000000a1", U_SALES = "00000000-0000-4000-8000-0000000000c1", U_ADMIN2 = "00000000-0000-4000-8000-0000000000d2";
const body = async (p) => (await p.locator("body").innerText()).replace(/\n/g, " | ");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const mint = (sub, email) => { const h = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ iss: "e2e", exp: 4102444800, role: "authenticated", aud: "authenticated", sub, email }); return h + "." + crypto.createHmac("sha256", process.env.E2E_JWT_SECRET).update(h).digest("base64url"); };
async function ctxFor(b, sub, email) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const token = mint(sub, email);
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify({ access_token: token, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: sub, email, aud: "authenticated" } })).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
  return { ctx, token };
}
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 300)); } };
const saldo = async (ctx) => { const p = await openPage(ctx, "/dashboard"); const m = (await body(p)).match(/R\$\s([\d.]+,\d{2})\s\|\s+\|\sSaldo das contas/); await p.close(); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : NaN; };
const audit = (entity) => PSQL(`select count(*) from deletion_audit where entity_type='${entity}' and status='COMPLETED'`);
const dialog = (p) => p.getByRole("alertdialog");
const ready = async (p) => { await dialog(p).getByRole("button", { name: /Confirmar (exclusão|cancelamento)/ }).waitFor({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300); };

(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  PSQL(`insert into organizations (id, name) values ('${O2}','Outra Org E2E') on conflict do nothing`);
  PSQL(`insert into auth.users (id,email) values ('${U_SALES}','vendas@e2e.test'),('${U_ADMIN2}','admin2@e2e.test') on conflict do nothing`);
  PSQL(`insert into profiles (id, organization_id, name, email, role) values ('${U_SALES}','${O}','Vendas','vendas@e2e.test','SALES'),('${U_ADMIN2}','${O2}','Admin2','admin2@e2e.test','ADMIN') on conflict do nothing`);
  const PIPE = PSQL(`select pipeline_id||'|'||id from pipeline_stages where organization_id='${O}' order by position limit 1`).split("|");

  // ---- LEAD com histórico, atividade, negócio e proposta; contrato de outro lado referenciando a proposta
  const L = "30000000-0000-4000-8000-0000000000e1";
  PSQL(`insert into leads (id, organization_id, name, pipeline_id, stage_id) values ('${L}','${O}','Lead Exclusão E2E','${PIPE[0]}','${PIPE[1]}')`);
  PSQL(`insert into lead_activities (organization_id, lead_id, type) values ('${O}','${L}','NOTE'),('${O}','${L}','CALL')`);
  PSQL(`insert into lead_stage_history (organization_id, lead_id, to_pipeline_id, to_stage_id, to_position) values ('${O}','${L}','${PIPE[0]}','${PIPE[1]}',1)`);
  PSQL(`insert into deals (organization_id, lead_id, mrr, tcv) values ('${O}','${L}',1000,12000)`);
  PSQL(`insert into proposals (id, organization_id, lead_id, title) values ('40000000-0000-4000-8000-0000000000e1','${O}','${L}','Proposta E2E')`);
  PSQL(`insert into appointments (id, organization_id, title, starts_at, ends_at, lead_id) values ('60000000-0000-4000-8000-0000000000e1','${O}','Reunião do lead E2E', now()+interval '2 days', now()+interval '2 days 1 hour','${L}')`);
  const openLead = async () => { const p = await openPage(ctx, "/crm/pipeline"); await p.getByText("Lead Exclusão E2E").first().click(); await p.getByRole("button", { name: "Excluir lead" }).click(); await ready(p); return p; };

  await section("lead: cancelar não altera o banco", async () => {
    const p = await openLead();
    const t = await body(p);
    check("lead: prévia mostra nome, atividades, negócio com valor, desvinculados e aviso de irreversibilidade", /Lead Exclusão E2E/.test(t) && /2 × Atividades/.test(t) && /1 × Oportunidades.*12\.000,00/.test(t) && /Compromissos da agenda \(mantidos/.test(t) && /irrevers/i.test(t), t.slice(-700));
    await dialog(p).getByRole("button", { name: "Cancelar" }).click(); await p.waitForTimeout(500);
    check("lead: após Cancelar, nada mudou no banco", PSQL(`select (select count(*) from leads where id='${L}')||'/'||(select count(*) from lead_activities where lead_id='${L}')||'/'||(select count(*) from deals where lead_id='${L}')`) === "1/2/1");
    await p.close();
  });

  await section("lead: reversão atômica quando uma etapa falha", async () => {
    PSQL(`create or replace function public.e2e_block() returns trigger language plpgsql as 'begin raise exception ''E2E_FALHA_INJETADA''; end'`);
    PSQL(`create trigger e2e_block_delete before delete on public.lead_stage_history for each row execute function public.e2e_block()`);
    const p = await openLead();
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(2500);
    const t = await body(p);
    check("lead: falha no meio → mensagem clara, sem erro técnico de FK", /Nada foi alterado/.test(t) && !/foreign key|violates/i.test(t), t.slice(-300));
    check("lead: falha no meio → NADA foi removido (atividades, negócio e proposta intactos) e sem auditoria", PSQL(`select (select count(*) from leads where id='${L}')||'/'||(select count(*) from lead_activities where lead_id='${L}')||'/'||(select count(*) from deals where lead_id='${L}')||'/'||(select count(*) from proposals where lead_id='${L}')||'/'||(select count(*) from deletion_audit where entity_id='${L}')`) === "1/2/1/1/0");
    PSQL(`drop trigger e2e_block_delete on public.lead_stage_history`); PSQL(`drop function public.e2e_block()`);
    await p.close();
  });

  await section("lead: prévia desatualizada pede nova confirmação; depois exclui com tratamento automático", async () => {
    const p = await openLead();
    PSQL(`insert into lead_activities (organization_id, lead_id, type) values ('${O}','${L}','EMAIL')`); // muda o impacto depois da prévia
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(2000);
    check("lead: impacto mudou → pede nova confirmação (3 atividades) e nada foi excluído", /mudaram desde a prévia/.test(await body(p)) && /3 × Atividades/.test(await body(p)) && PSQL(`select count(*) from leads where id='${L}'`) === "1");
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("lead: excluído (banco) com atividades, histórico, negócio e proposta", PSQL(`select (select count(*) from leads where id='${L}')||'/'||(select count(*) from lead_activities where lead_id='${L}')||'/'||(select count(*) from lead_stage_history where lead_id='${L}')||'/'||(select count(*) from deals where lead_id='${L}')||'/'||(select count(*) from proposals where lead_id='${L}')`) === "0/0/0/0/0");
    check("lead: compromisso da agenda preservado e desvinculado", PSQL(`select count(*)||'/'||coalesce(max(lead_id::text),'null') from appointments where id='60000000-0000-4000-8000-0000000000e1'`) === "1/null");
    check("lead: auditoria registrada (sem nome do lead)", audit("lead") === "1" && PSQL(`select count(*) from deletion_audit where entity_id='${L}' and impact::text like '%Lead Exclusão%'`) === "0");
    const tb = await body(p);
    check("lead: mensagem de sucesso exibida", /excluído com sucesso/i.test(tb), tb.slice(-200));
    check("lead: sumiu da listagem sem recarregar manualmente", !/Lead Exclusão E2E/.test(tb), (tb.match(/.{60}Lead Exclusão E2E.{60}/) || [""])[0]);
    await p.close();
  });

  await section("lead sem dependências: confirmação simples", async () => {
    const L2 = "30000000-0000-4000-8000-0000000000e2";
    PSQL(`insert into leads (id, organization_id, name, pipeline_id, stage_id) values ('${L2}','${O}','Lead Simples E2E','${PIPE[0]}','${PIPE[1]}')`);
    const p = await openPage(ctx, "/crm/pipeline"); await p.getByText("Lead Simples E2E").first().click(); await p.getByRole("button", { name: "Excluir lead" }).click(); await ready(p);
    const t = await body(p);
    check("lead sem vínculos: confirmação simples ('não tem registros vinculados')", /não tem registros vinculados/.test(t), t.slice(-300));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(2500);
    check("lead sem vínculos: excluído", PSQL(`select count(*) from leads where id='${L2}'`) === "0");
    await p.close();
  });

  // ---- FORMULÁRIO publicado com versão, sessões e lead independente
  await section("formulário publicado com respostas", async () => {
    const F = "70000000-0000-4000-8000-0000000000e1", V = "71000000-0000-4000-8000-0000000000e1", LF = "30000000-0000-4000-8000-0000000000e3";
    PSQL(`insert into public_forms (id, organization_id, slug, config_key, name, status) values ('${F}','${O}','form-del-e2e','form-del-e2e','Form Exclusão E2E','DRAFT')`);
    PSQL(`insert into public_form_versions (id, organization_id, form_id, version_number, label, config, content_hash, status) values ('${V}','${O}','${F}',1,'v1','{}'::jsonb,'h-del-e2e','PUBLISHED')`);
    PSQL(`update public_forms set published_version_id='${V}', status='PUBLISHED' where id='${F}'`);
    PSQL(`insert into leads (id, organization_id, name, pipeline_id, stage_id) values ('${LF}','${O}','Lead do Form E2E','${PIPE[0]}','${PIPE[1]}')`);
    PSQL(`insert into form_sessions (organization_id, form_id, form_version_id, session_key, started_at, completed_at, lead_id) values ('${O}','${F}','${V}','s1',now(),now(),'${LF}'),('${O}','${F}','${V}','s2',now(),null,null)`);
    const p = await openPage(ctx, "/forms");
    await p.locator("tr", { hasText: "Form Exclusão E2E" }).getByRole("button", { name: "Excluir" }).click(); await ready(p);
    const t = await body(p);
    check("form: prévia mostra versões, sessões (1 concluída), lead preservado e link público desativado", /1 × Versões/.test(t) && /2 × Sessões de resposta \(1 concluídas\)/.test(t) && /1 × Leads gerados/.test(t) && /link público será desativado/.test(t), t.slice(-600));
    const pub = await b.newContext(); const pg = await pub.newPage(); const r0 = await pg.goto(`http://127.0.0.1:${APP}/f/form-del-e2e`).catch(() => null);
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("form: excluído com versões e sessões; lead independente preservado", PSQL(`select (select count(*) from public_forms where id='${F}')||'/'||(select count(*) from public_form_versions where form_id='${F}')||'/'||(select count(*) from form_sessions where form_id='${F}')||'/'||(select count(*) from leads where id='${LF}')`) === "0/0/0/1");
    check("form: some da listagem imediatamente e mostra sucesso", !/Form Exclusão E2E/.test(await p.locator("table").innerText()) && /excluído com sucesso/i.test(await body(p)));
    const r1 = await pg.goto(`http://127.0.0.1:${APP}/f/form-del-e2e`).catch(() => null);
    check("form: link público deixa de abrir (404)", !r1 || r1.status() === 404, `antes=${r0 && r0.status()} depois=${r1 && r1.status()}`);
    await pub.close(); await p.close();
  });

  // ---- CLIENTE com contrato, serviço, financeiro (recebido e em aberto), tarefa, conta de anúncios
  await section("cliente com vínculos", async () => {
    const C = "50000000-0000-4000-8000-0000000000e1", S = "51000000-0000-4000-8000-0000000000e1", K = "53000000-0000-4000-8000-0000000000e1", A = "54000000-0000-4000-8000-0000000000e1";
    PSQL(`insert into clients (id, organization_id, trade_name) values ('${C}','${O}','Cliente Exclusão E2E')`);
    PSQL(`insert into service_types (id, organization_id, name) values ('${S}','${O}','Serviço Exclusão E2E')`);
    PSQL(`insert into client_services (organization_id, client_id, service_type_id, billing_type, amount) values ('${O}','${C}','${S}','RECURRING',2000)`);
    PSQL(`insert into contracts (id, organization_id, client_id, title, billing_type, monthly_value) values ('${K}','${O}','${C}','Contrato Exclusão E2E','RECURRING',2000)`);
    PSQL(`insert into financial_accounts (id, organization_id, name, type) values ('${A}','${O}','Conta Exclusão E2E','BANK')`);
    PSQL(`insert into receivables (id, organization_id, client_id, description, competence_date, due_date, amount) values ('55000000-0000-4000-8000-0000000000e1','${O}','${C}','Cobrança paga E2E',current_date,current_date,900),('55000000-0000-4000-8000-0000000000e2','${O}','${C}','Cobrança aberta E2E',current_date,current_date,300)`);
    PSQL(`insert into receivable_payments (organization_id, receivable_id, financial_account_id, amount, paid_at) values ('${O}','55000000-0000-4000-8000-0000000000e1','${A}',900,current_date)`);
    PSQL(`insert into ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values ('56000000-0000-4000-8000-0000000000e1','${O}','${C}','act_9','Conta Ads Exclusão E2E','BRL','America/Sao_Paulo','ACTIVE')`);
    const p = await openPage(ctx, `/clientes/${C}`);
    await p.getByRole("button", { name: "Excluir", exact: true }).first().click(); await ready(p);
    const t = await body(p);
    check("cliente: prévia lista contratos, serviços, cobrança aberta (excluída), cobrança com recebimento (mantida), conta de anúncios (desvinculada)", /1 × Contratos/.test(t) && /1 × Contas a receber SEM pagamentos.*300,00/.test(t) && /1 × Contas a receber COM recebimentos.*900,00/.test(t) && /1 × Contas de anúncios/.test(t) && /irrevers/i.test(t), t.slice(-900));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForURL(/\/clientes$/, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(1500);
    check("cliente: excluído com contrato e serviços; redirecionou para a lista", PSQL(`select (select count(*) from clients where id='${C}')||'/'||(select count(*) from contracts where client_id='${C}')||'/'||(select count(*) from client_services where client_id='${C}')`) === "0/0/0" && /\/clientes$/.test(p.url()), p.url());
    check("cliente: cobrança em aberto removida; recebida mantida e desvinculada; recebimento íntegro", PSQL(`select (select count(*) from receivables where id='55000000-0000-4000-8000-0000000000e2')||'/'||(select count(*) from receivables where id='55000000-0000-4000-8000-0000000000e1' and client_id is null)||'/'||(select count(*) from receivable_payments where receivable_id='55000000-0000-4000-8000-0000000000e1' and amount=900)`) === "0/1/1");
    check("cliente: conta de anúncios preservada, sem cliente", PSQL(`select count(*) from ad_accounts where id='56000000-0000-4000-8000-0000000000e1' and client_id is null`) === "1");
    check("cliente: lista não mostra mais o cliente (sem recarregar manualmente)", !/Cliente Exclusão E2E/.test(await body(p)));
    await p.close();
  });

  // ---- FINANCEIRO: lançamento com recebimento parcial (exclui) e lançamento gerado por contrato (estorno + cancelamento)
  await section("financeiro", async () => {
    const A = "54000000-0000-4000-8000-0000000000e2", C = "50000000-0000-4000-8000-0000000000e2", K = "53000000-0000-4000-8000-0000000000e2";
    PSQL(`insert into financial_accounts (id, organization_id, name, type) values ('${A}','${O}','Conta Fin Exclusão E2E','BANK')`);
    PSQL(`insert into receivables (id, organization_id, description, competence_date, due_date, amount) values ('55000000-0000-4000-8000-0000000000f1','${O}','Lançamento errado E2E',current_date,current_date,1000)`);
    PSQL(`insert into receivable_payments (organization_id, receivable_id, financial_account_id, amount, paid_at) values ('${O}','55000000-0000-4000-8000-0000000000f1','${A}',400,current_date)`);
    const antes = await saldo(ctx);
    const p = await openPage(ctx, "/financeiro/lancamentos");
    await p.locator("tr, li, div", { hasText: "Lançamento errado E2E" }).last().getByRole("button", { name: "Excluir" }).click(); await ready(p);
    const t = await body(p);
    check("financeiro: prévia mostra recebimento parcial com valor e consequência nos saldos", /Recebimentos vinculados.*400,00/.test(t) && /Saldo das contas, fluxo de caixa/.test(t), t.slice(-600));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    check("financeiro: lançamento e recebimento excluídos (sem pagamento órfão) + trilha de auditoria", PSQL(`select (select count(*) from receivables where id='55000000-0000-4000-8000-0000000000f1')||'/'||(select count(*) from receivable_payments where receivable_id='55000000-0000-4000-8000-0000000000f1')||'/'||(select count(*) from financial_entry_audit where entry_id='55000000-0000-4000-8000-0000000000f1' and action='DELETED')`) === "0/0/1");
    const depois = await saldo(ctx);
    check("financeiro: saldo das contas no dashboard caiu exatamente 400,00", Math.abs((antes - depois) - 400) < 0.005, `${antes} → ${depois}`);
    await p.close();
    // gerado por contrato: não pode sumir do histórico → estorno + cancelamento
    PSQL(`insert into clients (id, organization_id, trade_name) values ('${C}','${O}','Cliente Contrato Fin E2E')`);
    PSQL(`insert into contracts (id, organization_id, client_id, title, billing_type, monthly_value) values ('${K}','${O}','${C}','Contrato Fin E2E','RECURRING',700)`);
    PSQL(`insert into receivables (id, organization_id, client_id, contract_id, description, competence_date, due_date, amount) values ('55000000-0000-4000-8000-0000000000f2','${O}','${C}','${K}','Cobrança do contrato E2E',current_date,current_date,700)`);
    PSQL(`insert into receivable_payments (organization_id, receivable_id, financial_account_id, amount, paid_at) values ('${O}','55000000-0000-4000-8000-0000000000f2','${A}',700,current_date)`);
    const antes2 = await saldo(ctx);
    const q = await openPage(ctx, "/financeiro/lancamentos");
    await q.locator("tr, li, div", { hasText: "Cobrança do contrato E2E" }).last().getByRole("button", { name: "Excluir" }).click(); await ready(q);
    const t2 = await body(q);
    check("financeiro: movimentação gerada por contrato → prévia fala em ESTORNO e cancelamento", /Cancelar com estorno/.test(t2) && /ESTORNADOS/.test(t2) && /CANCELADO e mantido/.test(t2), t2.slice(-600));
    await dialog(q).getByRole("button", { name: "Confirmar cancelamento" }).click(); await q.waitForTimeout(3000);
    check("financeiro: lançamento cancelado e mantido; recebimento estornado (não apagado)", PSQL(`select (select status from receivables where id='55000000-0000-4000-8000-0000000000f2')||'/'||(select count(*) from receivable_payments where receivable_id='55000000-0000-4000-8000-0000000000f2' and reversed_at is not null)`) === "CANCELLED/1");
    check("financeiro: saldo das contas caiu 700,00 pelo estorno", Math.abs((antes2 - (await saldo(ctx))) - 700) < 0.005);
    await q.close();
  });

  // ---- CONTRATO (qualquer status) pela tela
  await section("contrato ativo", async () => {
    const C = "50000000-0000-4000-8000-0000000000e3", K = "53000000-0000-4000-8000-0000000000e3";
    PSQL(`insert into clients (id, organization_id, trade_name) values ('${C}','${O}','Cliente Contrato E2E')`);
    PSQL(`insert into contracts (id, organization_id, client_id, title, billing_type, monthly_value, status) values ('${K}','${O}','${C}','Contrato Ativo Exclusão E2E','RECURRING',500,'ACTIVE')`);
    PSQL(`insert into contract_amendments (organization_id, contract_id, number, kind, effective_on, description) values ('${O}','${K}',1,'AMOUNT_CHANGE',current_date,'aditivo e2e')`);
    const p = await openPage(ctx, `/contratos/${K}`);
    await p.getByRole("button", { name: "Excluir", exact: true }).first().click(); await ready(p);
    check("contrato ativo: prévia detalha aditivos e valor mensal", /1 × Aditivos/.test(await body(p)) && /500/.test(await body(p)));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForURL(/\/contratos$/, { timeout: 15000 }).catch(() => {});
    check("contrato ativo: excluído com aditivos; cliente preservado", PSQL(`select (select count(*) from contracts where id='${K}')||'/'||(select count(*) from contract_amendments where contract_id='${K}')||'/'||(select count(*) from clients where id='${C}')`) === "0/0/1");
    await p.close();
  });

  // ---- COMPROMISSO vinculado ao Google (sem conexão): falha registrada, nada excluído, retentativa e "excluir mesmo assim"
  await section("compromisso com evento no Google", async () => {
    const AP = "60000000-0000-4000-8000-0000000000e2";
    PSQL(`insert into appointments (id, organization_id, title, starts_at, ends_at, google_event_id, owner_profile_id) values ('${AP}','${O}','Reunião Google E2E', now()+interval '1 day', now()+interval '1 day 1 hour','evt_e2e','${U_ADMIN}')`);
    const p = await openPage(ctx, "/agenda?view=list"); await p.getByText("Reunião Google E2E").first().click();
    await p.getByRole("button", { name: "Excluir", exact: true }).click(); await ready(p);
    check("compromisso: prévia avisa que o evento do Google também será cancelado", /Google Calendar também será cancelado/.test(await body(p)), (await body(p)).slice(-300));
    await dialog(p).getByRole("button", { name: "Confirmar exclusão" }).click(); await p.waitForTimeout(3000);
    const t = await body(p);
    check("compromisso: integração falhou → NÃO informa sucesso, nada excluído, oferece retentativa", /Não foi possível cancelar o evento no Google/.test(t) && !/excluído com sucesso/i.test(t) && PSQL(`select count(*) from appointments where id='${AP}'`) === "1" && /Tentar novamente/.test(t), t.slice(-400));
    check("compromisso: falha externa registrada na auditoria", PSQL(`select count(*) from deletion_audit where entity_id='${AP}' and status='EXTERNAL_FAILED'`) === "1");
    await dialog(p).getByRole("button", { name: "Excluir mesmo assim" }).click(); await p.waitForTimeout(3000);
    check("compromisso: 'Excluir mesmo assim' (ciente) exclui e audita", PSQL(`select count(*) from appointments where id='${AP}'`) === "0" && PSQL(`select count(*) from deletion_audit where entity_id='${AP}' and status='COMPLETED'`) === "1");
    await p.close();
  });

  // ---- PERMISSÃO e ISOLAMENTO (API real, com sessões de outros usuários)
  await section("permissão e isolamento", async () => {
    const L3 = "30000000-0000-4000-8000-0000000000e4";
    PSQL(`insert into leads (id, organization_id, name, pipeline_id, stage_id) values ('${L3}','${O}','Lead Protegido E2E','${PIPE[0]}','${PIPE[1]}')`);
    const sales = await ctxFor(b, U_SALES, "vendas@e2e.test");
    const ps = await openPage(sales.ctx, "/crm/pipeline"); await ps.getByText("Lead Protegido E2E").first().click();
    const btn = ps.getByRole("button", { name: "Excluir lead" });
    if (await btn.count()) { await btn.click(); await ps.waitForTimeout(1500); }
    check("permissão: usuário SALES não consegue excluir (mensagem de permissão, nada removido)", PSQL(`select count(*) from leads where id='${L3}'`) === "1" && (!(await btn.count()) || /administradores|permissão/i.test(await body(ps))), (await body(ps)).slice(-250));
    await ps.close();
    const call = async (token, fn, args) => (await fetch(`http://127.0.0.1:${process.env.E2E_PROXY_PORT}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}`, apikey: token }, body: JSON.stringify(args) })).json();
    const r1 = await call(sales.token, "deletion_preview", { p_entity: "lead", p_id: L3 });
    check("permissão (API): SALES recebe QARVON_FORBIDDEN direto na RPC", /QARVON_FORBIDDEN/.test(JSON.stringify(r1)), JSON.stringify(r1));
    const other = await ctxFor(b, U_ADMIN2, "admin2@e2e.test");
    const r2 = await call(other.token, "deletion_preview", { p_entity: "lead", p_id: L3 });
    const r3 = await call(other.token, "deletion_execute", { p_entity: "lead", p_id: L3, p_fingerprint: "x", p_reason: null });
    check("isolamento: admin de OUTRA organização não vê nem exclui o lead (NOT_FOUND)", /QARVON_NOT_FOUND/.test(JSON.stringify(r2)) && /QARVON_NOT_FOUND/.test(JSON.stringify(r3)) && PSQL(`select count(*) from leads where id='${L3}'`) === "1", JSON.stringify([r2, r3]));
    const del = await fetch(`http://127.0.0.1:${process.env.E2E_PROXY_PORT}/rest/v1/leads?id=eq.${L3}`, { method: "DELETE", headers: { authorization: `Bearer ${mint(U_ADMIN, "owner@e2e.test")}`, apikey: sales.token } });
    check("segurança: DELETE direto na tabela continua negado, mesmo para ADMIN", PSQL(`select count(*) from leads where id='${L3}'`) === "1" && del.status !== 204, String(del.status));
    // mesmos entities restantes pela RPC (admin): conta de anúncios, tarefa, serviço, aditivo aplicado bloqueado, proposta
    const adm = mint(U_ADMIN, "owner@e2e.test");
    PSQL(`insert into ad_accounts (id, organization_id, meta_account_id, name, currency, timezone, status) values ('56000000-0000-4000-8000-0000000000e2','${O}','act_8','Conta Ads E2E 2','BRL','America/Sao_Paulo','ACTIVE')`);
    PSQL(`insert into ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend) values ('${O}','56000000-0000-4000-8000-0000000000e2','AD_ACCOUNT','56000000-0000-4000-8000-0000000000e2',current_date-1,'BRL',10)`);
    const pv = await call(adm, "deletion_preview", { p_entity: "ad_account", p_id: "56000000-0000-4000-8000-0000000000e2" });
    const ex = await call(adm, "deletion_execute", { p_entity: "ad_account", p_id: "56000000-0000-4000-8000-0000000000e2", p_fingerprint: pv.fingerprint, p_reason: null });
    check("conta de anúncios: prévia mostra métricas e gasto; exclusão remove conta e métricas", pv.delete?.some((i) => i.key === "ad_metrics_daily" && i.amount === 10) && ex.status === "success" && PSQL(`select count(*) from ad_accounts where id='56000000-0000-4000-8000-0000000000e2'`) === "0" && PSQL(`select count(*) from ad_metrics_daily where entity_id='56000000-0000-4000-8000-0000000000e2'`) === "0", JSON.stringify([pv, ex]).slice(0, 300));
    const Cx = "50000000-0000-4000-8000-0000000000e4", Kx = "53000000-0000-4000-8000-0000000000e4";
    PSQL(`insert into clients (id, organization_id, trade_name) values ('${Cx}','${O}','Cliente Aditivo E2E')`);
    PSQL(`insert into contracts (id, organization_id, client_id, title, billing_type, monthly_value) values ('${Kx}','${O}','${Cx}','Contrato Aditivo E2E','RECURRING',100)`);
    PSQL(`insert into contract_amendments (id, organization_id, contract_id, number, kind, effective_on, description, applied_at) values ('57000000-0000-4000-8000-0000000000e1','${O}','${Kx}',1,'AMOUNT_CHANGE',current_date,'aplicado',now())`);
    const pa = await call(adm, "deletion_preview", { p_entity: "amendment", p_id: "57000000-0000-4000-8000-0000000000e1" });
    check("aditivo aplicado: prévia explica que exige novo aditivo (sem apagar histórico contratual)", /novo aditivo/.test(pa.blocked ?? ""), JSON.stringify(pa).slice(0, 200));
    const T = "58000000-0000-4000-8000-0000000000e1";
    const ST = PSQL(`select id from production_stages where organization_id='${O}' limit 1`);
    PSQL(`insert into production_tasks (id, organization_id, client_id, stage_id, title) values ('${T}','${O}','${Cx}','${ST}','Tarefa E2E')`);
    PSQL(`insert into production_task_comments (organization_id, task_id, author_profile_id, body) values ('${O}','${T}','${U_ADMIN}','c')`);
    const pt = await call(adm, "deletion_preview", { p_entity: "production_task", p_id: T });
    const et = await call(adm, "deletion_execute", { p_entity: "production_task", p_id: T, p_fingerprint: pt.fingerprint, p_reason: null });
    check("tarefa: exclui com comentários", et.status === "success" && PSQL(`select count(*) from production_task_comments where task_id='${T}'`) === "0");
    check("auditoria: operações registradas com responsável", Number(PSQL(`select count(*) from deletion_audit where actor_id='${U_ADMIN}'`)) >= 6);
  });
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
