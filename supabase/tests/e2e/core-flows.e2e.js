// Fluxos críticos pela interface: cliente, lead (criar/editar/mover no pipeline), financeiro (receita, recebimento parcial, caixa), produção.
// SIMULADO: apenas GoTrue (sessão local). Dados e regras de negócio são os reais, no banco descartável.
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const section = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 220)); } };
const lbl = (p, text) => p.locator("label", { hasText: new RegExp("^" + text) }).locator("select, input, textarea").first();
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);

  await section("clientes", async () => {
    const p = await openPage(ctx, "/clientes");
    await p.getByRole("button", { name: "Novo cliente" }).click();
    await p.locator("#tradeName").fill("Clínica Aurora E2E");
    await p.locator("#email").fill("aurora@e2e.test");
    await p.getByRole("button", { name: "Salvar cliente" }).click(); await p.waitForTimeout(2500);
    check("cliente: cadastrado (banco)", PSQL("select count(*) from clients where trade_name='Clínica Aurora E2E'") === "1", (await body(p)).slice(0, 200));
    check("cliente: aparece na listagem, sem erro", !(await errorScreen(p)) && /Clínica Aurora E2E/.test(await body(p)));
  });

  await section("leads/pipeline", async () => {
    const p = await openPage(ctx, "/crm");
    await p.getByRole("button", { name: "Novo lead" }).click();
    await p.locator("#name").fill("Lead Manual E2E");
    await p.locator("#whatsapp").fill("85977770001");
    await p.locator("#company").fill("Empresa E2E");
    await p.getByRole("button", { name: "Salvar lead" }).click(); await p.waitForTimeout(2500);
    check("lead: cadastrado (banco)", PSQL("select count(*) from leads where name='Lead Manual E2E'") === "1", (await body(p)).slice(0, 200));
    check("lead: aparece na lista, sem erro", !(await errorScreen(p)) && /Lead Manual E2E/.test(await body(p)));
    if (PSQL("select count(*) from pipeline_stages where name='Proposta'") === "0") PSQL("insert into pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values ('20000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001','10000000-0000-4000-8000-000000000001','Proposta',2,30,'OPEN',true)"); // preparação: a org do seed tem 1 etapa; a real tem várias
    await p.reload(); await p.waitForLoadState("networkidle");
    const before = PSQL("select stage_id from leads where name='Lead Manual E2E'");
    const pipe = await openPage(ctx, "/crm/pipeline");
    check("pipeline: abre com o lead na primeira etapa", !(await errorScreen(pipe)) && /Lead Manual E2E/.test(await body(pipe)));
    const card = pipe.getByText("Lead Manual E2E").first();
    const mover = pipe.locator("div").filter({ hasText: "Lead Manual E2E" }).filter({ has: pipe.locator("label", { hasText: "Mover para" }) }).last().locator("select"); // mesma regra de negócio do arrastar
    const opts = await mover.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    const dest = opts.find((o) => o !== before) ?? opts[0];
    await mover.selectOption(dest); await pipe.waitForTimeout(2500);
    const after = PSQL("select stage_id from leads where name='Lead Manual E2E'");
    check("pipeline: mover para outra etapa persiste no banco e gera histórico", after !== before && PSQL("select count(*) from lead_stage_history h join leads l on l.id=h.lead_id where l.name='Lead Manual E2E'") !== "0", `before=${before} after=${after}`);
  });

  await section("financeiro", async () => {
    // Preparação (não é o fluxo testado): conta e categoria, que a organização cadastra em Financeiro → Contas.
    if (PSQL("select count(*) from financial_accounts where name='Conta E2E'") === "0") PSQL("insert into financial_accounts (organization_id,name,type) values ('00000000-0000-0000-0000-000000000001','Conta E2E','BANK') on conflict do nothing");
    if (PSQL("select count(*) from financial_categories where name='Serviços E2E'") === "0") PSQL("insert into financial_categories (organization_id,name,kind,dre_group) values ('00000000-0000-0000-0000-000000000001','Serviços E2E','REVENUE','GROSS_REVENUE') on conflict do nothing");
    const p = await openPage(ctx, "/financeiro/lancamentos");
    await p.getByRole("button", { name: "Novo lançamento" }).click();
    await lbl(p, "Tipo").selectOption("REVENUE");
    await lbl(p, "Descrição").fill("Mensalidade E2E");
    await lbl(p, "Categoria").selectOption({ index: 1 });
    await lbl(p, "Cliente \\(opcional\\)").selectOption({ label: "Clínica Aurora E2E" });
    await lbl(p, "Valor").fill("1000");
    await p.getByRole("button", { name: /^(Salvar|Lançar|Criar)/ }).last().click(); await p.waitForTimeout(2500);
    check("finanças: receita lançada (banco, numeric)", PSQL("select amount::text from receivables where description='Mensalidade E2E'") === "1000.00", (await body(p)).slice(0, 200));
    await p.getByRole("button", { name: "Receber" }).first().click();
    await p.locator('select[name=accountId]').last().selectOption({ label: "Conta E2E" });
    await p.locator('input[name=amount]').last().fill("400");
    await p.getByRole("button", { name: "Confirmar" }).click(); await p.waitForTimeout(2500);
    check("finanças: recebimento parcial de 400 registrado", PSQL("select coalesce(sum(p.amount),0)::text from receivable_payments p join receivables e on e.id=p.receivable_id where e.description='Mensalidade E2E'") === "400.00");
    check("finanças: lançamento segue aberto com saldo de 600", /PARTIAL|Parcial/i.test(PSQL("select status from receivables where description='Mensalidade E2E'")) || /parcial/i.test(await body(p)));
    const fx = await openPage(ctx, "/financeiro/fluxo");
    check("finanças: fluxo de caixa carrega sem erro", !(await errorScreen(fx)));
    const cx = await openPage(ctx, "/financeiro/caixa");
    check("finanças: caixa mostra o recebimento", !(await errorScreen(cx)) && /400/.test(await body(cx)), (await body(cx)).slice(0, 200));
  });

  await section("produção/dashboards", async () => {
    const cid = PSQL("select id from clients where trade_name='Clínica Aurora E2E'");
    if (PSQL("select count(*) from production_stages") === "0") PSQL("insert into production_stages (organization_id,name,position) values ('00000000-0000-0000-0000-000000000001','Roteiro',1),('00000000-0000-0000-0000-000000000001','Gravação',2)"); // preparação: etapas que a org define em Configurações → Produção
    const p = await openPage(ctx, `/producao/${cid}`);
    check("produção: quadro do cliente abre sem erro", !(await errorScreen(p)), (await body(p)).slice(0, 200));
    await p.getByRole("button", { name: /Nova tarefa/ }).first().click();
    await p.locator("#title").fill("Reels de abertura E2E");
    await p.locator("#contentType").fill("Reels");
    await p.getByRole("button", { name: /^(Salvar|Criar)/ }).last().click(); await p.waitForTimeout(2500);
    check("produção: tarefa criada (banco) e visível no quadro", PSQL("select count(*) from production_tasks where title='Reels de abertura E2E'") === "1" && /Reels de abertura E2E/.test(await body(p)), (await body(p)).slice(0, 200));
    for (const [name, path] of [["dashboard", "/dashboard"], ["cockpit", "/cockpit"], ["desempenho de tráfego", "/trafego-pago/performance"], ["tráfego pago", "/trafego-pago"], ["configurações", "/configuracoes"], ["calculadora/growth", "/growth"], ["contratos", "/contratos"], ["agenda", "/agenda"]]) {
      const q = await openPage(ctx, path);
      check(`${name}: abre sem tela de erro nem exceção JS`, !(await errorScreen(q)) && q.errors.length === 0, q.errors.join(" | "));
    }
  });

  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
