// Calculadora (Growth): preencher, calcular, salvar simulação, nova revisão e gerar o PDF. Simulado: só o login.
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const O = "00000000-0000-0000-0000-000000000001";
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  // Catálogo de nichos de organização nova: semeado pelo gatilho (migration 20270114), sem cópia manual.
  const total = PSQL(`select count(*) from growth_niches where organization_id='${O}'`);
  check("org nova nasce com o catálogo de nichos (gatilho)", Number(total) >= 200, total);
  const N = "00000000-0000-0000-0000-0000000000f9";
  PSQL(`insert into organizations (id, name) values ('${N}','Org Nichos E2E')`);
  check("segunda org nova também recebe o catálogo", PSQL(`select count(*) from growth_niches where organization_id='${N}'`) === total);
  PSQL(`update growth_niches set category='Personalizada', active=false where organization_id='${N}' and slug='moda-feminina'`);
  PSQL(`delete from growth_niches where organization_id='${N}' and slug='bolsas'`);
  PSQL(`select public._seed_growth_niches('${N}')`);
  check("reaplicar preserva personalização e status", PSQL(`select category||active from growth_niches where organization_id='${N}' and slug='moda-feminina'`) === "Personalizadafalse");
  check("reaplicar não duplica", PSQL(`select count(*) from growth_niches where organization_id='${N}'`) === total);
  const p = await openPage(ctx, "/growth");
  check("calculadora abre sem erro", !(await errorScreen(p)));
  await p.getByPlaceholder("Buscar nicho…").pressSequentially(PSQL(`select left(name,4) from growth_niches where organization_id='${O}' order by name limit 1`).toLowerCase(), { delay: 40 });
  await p.getByRole("option").first().locator("button").click();
  const nicho = PSQL("select 1") && (await p.getByPlaceholder("Buscar nicho…").inputValue());
  check("nicho escolhido pela lista", nicho.length > 0, nicho);
  const num = (label, v) => p.locator("label", { hasText: new RegExp("^" + label) }).locator("input").first().fill(v).then(() => p.keyboard.press("Tab"));
  await num("Investimento mensal", "10000");
  await num("Ticket médio real", "2500");
  await p.waitForTimeout(800);
  // preenche só o que a calculadora pedir como faltante (custo e conversão), sem alterar o que já veio do benchmark
  for (const [rx, v] of [[/^.* \(R\$\)$/, null]]) void rx, void v;
  const pend = await p.locator("label", { hasText: /^(Custo por lead|Custo por conversa|Custo por|De cada 100)/ }).count();
  for (let i = 0; i < pend; i++) {
    const inp = p.locator("label", { hasText: /^(Custo por|De cada 100)/ }).nth(i).locator("input").first();
    if (!(await inp.inputValue())) { await inp.fill(/De cada 100/.test(await p.locator("label", { hasText: /^(Custo por|De cada 100)/ }).nth(i).innerText()) ? "5" : "20"); await p.keyboard.press("Tab"); }
  }
  await p.waitForTimeout(800);
  const txt = await body(p);
  check("resultado calculado (faturamento e vendas esperadas exibidos)", /Faturamento/.test(txt) && /Vendas esperadas/.test(txt), txt.slice(0, 200));
  await p.getByPlaceholder("Nome da simulação").fill("Simulação E2E");
  await p.getByPlaceholder("Empresa (prospect)").fill("Prospect E2E");
  await p.getByRole("button", { name: "Salvar", exact: true }).click(); await p.waitForTimeout(3000);
  check("simulação salva (banco) com nome", PSQL("select count(*) from growth_simulations where name='Simulação E2E'") === "1", (await body(p)).slice(-300));
  check("revisão inicial registrada", PSQL("select count(*) from growth_simulation_revisions r join growth_simulations s on s.id=r.simulation_id where s.name='Simulação E2E'") !== "0");
  await p.waitForURL(/sim=/, { timeout: 10000 }).catch(() => {});
  check("após salvar, abre a simulação salva (URL com id)", /sim=[0-9a-f-]{36}/.test(p.url()), p.url());
  await p.waitForLoadState("networkidle");
  await p.getByRole("button", { name: "Salvar nova revisão" }).click(); await p.waitForTimeout(2500);
  check("nova revisão preserva a anterior", PSQL("select count(*) from growth_simulation_revisions r join growth_simulations s on s.id=r.simulation_id where s.name='Simulação E2E'") === "2");
  const id = PSQL("select id from growth_simulations where name='Simulação E2E'");
  const res = await ctx.request.get(`http://127.0.0.1:${APP}/api/growth/${id}/pdf`);
  const buf = await res.body();
  check("PDF gerado pelo link da simulação (application/pdf, assinatura %PDF)", res.status() === 200 && /pdf/.test(res.headers()["content-type"] || "") && buf.slice(0, 4).toString() === "%PDF" && buf.length > 3000, `${res.status()} ${buf.length}`);
  check("exportação do PDF registrada (banco)", PSQL(`select count(*) from growth_report_exports where simulation_id='${id}'`) !== "0");
  const h = await openPage(ctx, "/growth");
  check("histórico lista a simulação", /Simulação E2E/.test(await body(h)));
  check("sem exceções de JavaScript", p.errors.length === 0, p.errors.join(" | "));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
