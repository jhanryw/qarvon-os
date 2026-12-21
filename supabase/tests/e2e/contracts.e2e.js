// Serviços do cliente, contrato (minuta → ativação) e aditivo pela interface. Simulado: só o login (GoTrue).
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const O = "00000000-0000-0000-0000-000000000001";
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 240)); } };
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  PSQL(`insert into service_types (organization_id, name) values ('${O}','Gestão de tráfego E2E')`); // preparação: catálogo de serviços (Configurações → Serviços)
  PSQL(`insert into clients (organization_id, trade_name, status) values ('${O}','Cliente Contrato E2E','ACTIVE')`);
  const cid = PSQL("select id from clients where trade_name='Cliente Contrato E2E'");

  await section("serviços do cliente", async () => {
    const p = await openPage(ctx, `/clientes/${cid}`);
    p.on("dialog", (d) => d.accept(d.message().startsWith("Valor atual") ? "3500" : d.message().startsWith("Novo valor") ? "2026-12-21" : d.defaultValue() || ""));
    await p.getByRole("button", { name: "Adicionar serviço" }).first().click();
    await p.locator("#serviceTypeId").selectOption({ label: "Gestão de tráfego E2E" });
    await p.locator("#contractingModel").fill("Gestão mensal E2E");
    await p.locator("#billingType").selectOption("RECURRING");
    await p.locator("#amount").fill("2000");
    await p.locator("#dueDay").fill("10");
    await p.locator("#startsAt").fill("2026-12-01");
    await p.getByRole("button", { name: "Adicionar serviço" }).last().click(); await p.waitForTimeout(2500);
    check("serviço do cliente: criado com valor 2000 (banco)", PSQL(`select amount::text from client_services where client_id='${cid}' and contracting_model='Gestão mensal E2E'`) === "2000.00", (await body(p)).slice(0, 200));
    await p.getByRole("button", { name: "Alterar valor" }).first().click(); await p.waitForTimeout(3000);
    check("serviço do cliente: novo valor 3500 vira nova condição e a anterior (2000) é encerrada, sem sobrescrever", PSQL(`select count(*) from client_services where client_id='${cid}'`) === "2" && PSQL(`select count(*) from client_services where client_id='${cid}' and amount=2000 and ends_at is not null`) === "1" && PSQL(`select count(*) from client_service_events where client_id='${cid}'`) !== "0", (await body(p)).slice(0, 200));
  });

  await section("contrato e aditivo", async () => {
    const p = await openPage(ctx, "/contratos");
    await p.getByRole("button", { name: "Novo contrato" }).click();
    await p.locator("select").first().selectOption({ label: "Cliente Contrato E2E" });
    await p.getByPlaceholder(/Título do contrato/).fill("Contrato Tráfego E2E");
    await p.locator("label", { hasText: "Gestão mensal E2E" }).locator("input[type=checkbox]").last().check();
    await p.getByPlaceholder("Valor mensal").fill("3500");
    await p.getByPlaceholder("Dia de vencimento").fill("10");
    await p.locator('input[type="date"]').nth(0).fill("2026-12-01");
    await p.locator('input[type="date"]').nth(1).fill("2027-11-30");
    await p.getByRole("button", { name: "Salvar contrato" }).click(); await p.waitForTimeout(2500);
    check("contrato: serviço do cliente vinculado (banco)", PSQL("select count(*) from contract_services cs join contracts c on c.id=cs.contract_id where c.title='Contrato Tráfego E2E'") !== "0");
    check("contrato: minuta criada (banco)", PSQL("select status||'/'||monthly_value::text from contracts where title='Contrato Tráfego E2E'") === "DRAFT/3500.00", (await body(p)).slice(0, 240));
    const id = PSQL("select id from contracts where title='Contrato Tráfego E2E'");
    const d = await openPage(ctx, `/contratos/${id}`);
    await d.getByRole("button", { name: "Ativar contrato" }).click(); await d.waitForTimeout(3000);
    check("contrato: ativado (banco)", PSQL(`select status from contracts where id='${id}'`) === "ACTIVE", (await body(d)).slice(0, 240));
    await d.reload(); await d.waitForLoadState("networkidle");
    await d.getByRole("button", { name: "Novo aditivo" }).click();
    await d.locator("label", { hasText: /^Tipo/ }).locator("select").selectOption("AMOUNT_CHANGE");
    await d.locator("label", { hasText: /^Serviço/ }).locator("select").selectOption({ index: 1 });
    await d.locator("label", { hasText: /^Novo valor/ }).locator("input").fill("4200");
    await d.locator("label", { hasText: /^Vigência a partir de/ }).locator("input").fill("2027-01-01");
    await d.locator("label", { hasText: /^Descrição do aditivo/ }).locator("input").fill("Reajuste E2E");
    await d.getByRole("button", { name: "Registrar aditivo" }).click(); await d.waitForTimeout(3000);
    check("aditivo: registrado (banco) e listado", PSQL(`select count(*) from contract_amendments where contract_id='${id}' and description='Reajuste E2E'`) === "1" && /Reajuste E2E/.test(await body(d)), (await body(d)).slice(0, 240));
    check("contratos: sem tela de erro", !(await errorScreen(d)));
  });
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
