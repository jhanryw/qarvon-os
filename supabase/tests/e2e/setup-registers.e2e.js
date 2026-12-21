// Cadastros-base pela interface (antes preparados por SQL): contas financeiras, categorias, etapas comerciais e etapas de produção.
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const O = "00000000-0000-0000-0000-000000000001";
const body = (p) => p.locator("body").innerText();
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);

  // --- Financeiro: conta e categoria ---
  let p = await openPage(ctx, "/financeiro/contas");
  check("financeiro/contas abre sem erro", !(await errorScreen(p)));
  await p.getByPlaceholder("Nome").nth(0).fill("Conta E2E");
  await p.locator('select:has(option[value="BANK"])').first().selectOption("BANK");
  await p.getByPlaceholder("Saldo inicial").fill("1000");
  await p.getByRole("button", { name: "Adicionar" }).nth(0).click(); await p.waitForTimeout(2000);
  check("conta financeira criada (banco, numeric, ativa)", PSQL(`select type||'|'||initial_balance::text||'|'||active from financial_accounts where organization_id='${O}' and name='Conta E2E'`) === "BANK|1000.00|true", (await body(p)).slice(0, 300));
  check("conta aparece na lista", /Conta E2E — BANK/.test(await body(p)));
  await p.getByPlaceholder("Nome").nth(1).fill("Serviços E2E");
  await p.getByRole("button", { name: "Adicionar" }).nth(1).click(); await p.waitForTimeout(2000);
  check("categoria financeira criada (banco): receita / receita bruta", PSQL(`select kind||'|'||dre_group from financial_categories where organization_id='${O}' and name='Serviços E2E'`) === "REVENUE|GROSS_REVENUE", (await body(p)).slice(0, 300));
  await p.getByPlaceholder("Nome").nth(1).fill("Despesa E2E");
  await p.locator('select:has(option[value="EXPENSE"])').first().selectOption("EXPENSE");
  await p.getByRole("button", { name: "Adicionar" }).nth(1).click(); await p.waitForTimeout(2000);
  check("categoria de despesa criada (grupo de DRE de despesa)", /^EXPENSE\|(OPERATING_EXPENSE|DIRECT_COST)$/.test(PSQL(`select kind||'|'||dre_group from financial_categories where organization_id='${O}' and name='Despesa E2E'`)));
  await p.reload(); await p.waitForLoadState("networkidle");
  check("após recarregar, conta e categorias persistem, sem erro", !(await errorScreen(p)) && /Conta E2E/.test(await body(p)) && /Serviços E2E/.test(await body(p)) && /Despesa E2E/.test(await body(p)));
  // desativar e reativar a conta
  const row = p.locator("li", { hasText: "Conta E2E" });
  await row.getByRole("button", { name: "Desativar" }).click(); await p.waitForTimeout(1500);
  check("conta desativada (banco), histórico mantido", PSQL(`select active from financial_accounts where name='Conta E2E'`) === "f");
  await p.locator("li", { hasText: "Conta E2E" }).getByRole("button", { name: "Reativar" }).click(); await p.waitForTimeout(1500);
  check("conta reativada (banco)", PSQL(`select active from financial_accounts where name='Conta E2E'`) === "t");
  check("sem exceções de JavaScript (financeiro)", p.errors.length === 0, p.errors.join(" | "));

  // --- Comercial: etapa do pipeline ---
  p = await openPage(ctx, "/configuracoes/pipeline");
  check("configuracoes/pipeline abre sem erro", !(await errorScreen(p)));
  const antes = PSQL(`select count(*) from pipeline_stages where organization_id='${O}'`);
  await p.getByPlaceholder(/Nome da nova etapa/).fill("Proposta");
  await p.getByRole("button", { name: "Adicionar etapa" }).click(); await p.waitForTimeout(2000);
  check("etapa comercial criada (banco, ativa, posição única)", Number(PSQL(`select count(*) from pipeline_stages where organization_id='${O}'`)) === Number(antes) + 1 && PSQL(`select active from pipeline_stages where organization_id='${O}' and name='Proposta'`) === "t", (await body(p)).slice(0, 300));
  const nomes = await p.locator("input").evaluateAll((els) => els.map((e) => e.value));
  check("etapa 'Proposta' listada na tela", nomes.includes("Proposta"), nomes.join(","));
  const pos = PSQL(`select count(distinct position)=count(*) from pipeline_stages where organization_id='${O}' and active`);
  check("posições das etapas sem duplicidade", pos === "t", pos);
  await p.getByPlaceholder(/Nome da nova etapa/).fill("Etapa Descartável");
  await p.getByRole("button", { name: "Adicionar etapa" }).click(); await p.waitForTimeout(2000);
  p.once("dialog", (d) => d.accept());
  await p.locator('div.rounded-md:has(input[value="Etapa Descartável"])').getByRole("button", { name: "Excluir" }).click();
  await p.waitForTimeout(2000);
  check("etapa sem leads excluída (banco)", PSQL(`select count(*) from pipeline_stages where name='Etapa Descartável'`) === "0", (await body(p)).slice(0, 300));
  check("sem exceções de JavaScript (pipeline)", p.errors.length === 0, p.errors.join(" | "));

  // --- Produção: etapas ---
  p = await openPage(ctx, "/configuracoes/producao");
  check("configuracoes/producao abre sem erro", !(await errorScreen(p)));
  for (const n of ["Roteiro", "Gravação"]) {
    await p.getByPlaceholder(/Nome da nova etapa/).fill(n);
    await p.getByRole("button", { name: "Adicionar etapa" }).click(); await p.waitForTimeout(2000);
  }
  check("etapas de produção criadas na ordem (banco)", PSQL(`select string_agg(name, ',' order by position) from production_stages where organization_id='${O}' and active`) === "Roteiro,Gravação", PSQL(`select string_agg(name||position, ',') from production_stages where organization_id='${O}'`));
  await p.reload(); await p.waitForLoadState("networkidle");
  const nomesProd = await p.locator("input").evaluateAll((els) => els.map((e) => e.value));
  check("após recarregar, etapas persistem na tela", !(await errorScreen(p)) && nomesProd.includes("Roteiro") && nomesProd.includes("Gravação"), nomesProd.join(","));
  check("sem exceções de JavaScript (produção)", p.errors.length === 0, p.errors.join(" | "));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
