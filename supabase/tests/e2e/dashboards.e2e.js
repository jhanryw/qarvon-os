// Configurações (salvar/persistir) e Dashboard/Cockpit com indicadores conferidos contra o banco. Roda depois dos outros cenários (dados representativos).
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = async (p) => (await p.locator("body").innerText()).replace(/\n/g, " | ");
const O = "00000000-0000-0000-0000-000000000001";
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 240)); } };
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  await section("configurações", async () => {
    const p = await openPage(ctx, "/configuracoes/organizacao");
    await p.locator("#org-legal-name").fill("Qarvon Media E2E Ltda");
    await p.locator("#org-phone").fill("(85) 3000-0000");
    await p.locator("#org-email").fill("contato@e2e.test");
    await p.getByRole("button", { name: /Salvar/ }).click(); await p.waitForTimeout(2500);
    check("configurações: organização salva (banco)", PSQL(`select count(*) from organizations where id='${O}' and (legal_name='Qarvon Media E2E Ltda' or name='Qarvon Media E2E Ltda')`) === "1" || PSQL("select count(*) from organization_settings where phone='(85) 3000-0000'") !== "0", (await body(p)).slice(-250));
    await p.reload(); await p.waitForLoadState("networkidle");
    check("configurações: dados reaparecem após recarregar", (await p.locator("#org-legal-name").inputValue()) === "Qarvon Media E2E Ltda" && (await p.locator("#org-phone").inputValue()) === "(85) 3000-0000");
  });
  await section("dashboard/cockpit", async () => {
    // Indicadores conhecidos pelos cenários anteriores: contrato ativo 3.500/mês, receita lançada 1.000 com 400 recebidos na conta E2E (saldo inicial 1.000 cadastrado em Financeiro → Contas + 400 recebidos = 1.400).
    const exp = [["MRR contratual", "3.500,00"], ["ARR", "42.000,00"], ["Receita por competência", "1.000,00"], ["Receita recebida", "400,00"], ["Inadimplência", "0,00"], ["Saldo das contas", "1.400,00"]];
    for (const path of ["/dashboard", "/cockpit"]) {
      const p = await openPage(ctx, path);
      const t = await body(p);
      check(`${path}: abre sem erro nem exceção JS`, !(await errorScreen(p)) && p.errors.length === 0, p.errors.join(" | "));
      for (const [label, value] of exp) {
        const re = new RegExp(`R\\$\\s${value.replace(/\./g, "\\.")}\\s\\|\\s+\\|\\s${label}`);
        check(`${path}: ${label} = R$ ${value} (confere com os lançamentos/contratos)`, re.test(t), t.slice(t.indexOf(label) - 40, t.indexOf(label) + 40));
      }
    }
    const p2 = await openPage(ctx, "/dashboard");
    check("dashboard: filtro de período muda sem erro", await (async () => { await p2.getByRole("link", { name: "7 dias" }).first().click().catch(() => p2.getByText("7 dias").first().click()); await p2.waitForTimeout(2000); return !(await errorScreen(p2)); })());
  });
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
