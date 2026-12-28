// Mesa comercial de ponta a ponta: lead → diagnóstico/score → simulação → preço → proposta PDF, com ADMIN, SALES e anônimo.
const crypto = require("crypto");
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const O = "00000000-0000-0000-0000-000000000001", S = "00000000-0000-4000-8000-0000000000b2", L = "30000000-0000-4000-8000-000000000001";
const jwt = (claims) => { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); const h = b({ alg: "HS256", typ: "JWT" }) + "." + b({ iss: "e2e", exp: 4102444800, ...claims }); return h + "." + crypto.createHmac("sha256", process.env.E2E_JWT_SECRET).update(h).digest("base64url"); };

(async () => {
  PSQL(`insert into auth.users (id,email) values ('${S}','vendas@e2e.test') on conflict do nothing`);
  PSQL(`insert into public.profiles (id,organization_id,name,email,role) values ('${S}','${O}','Vendas','vendas@e2e.test','SALES') on conflict do nothing`);
  PSQL(`insert into public.leads (id,organization_id,pipeline_id,stage_id,name,company,segment) values ('${L}','${O}','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Contato Teste','Empresa Sintética','Aquários sob medida') on conflict do nothing`);
  const count = (kind) => Number(PSQL(`select count(*) from public.commercial_records where lead_id='${L}' and kind='${kind}'`));

  const b = await launch();
  const admin = await adminContext(b);
  const p = await openPage(admin, `/crm/${L}/comercial`);
  check("mesa abre para ADMIN", !(await errorScreen(p)) && (await p.getByRole("heading", { name: /Mesa comercial/ }).isVisible()));
  check("mercado novo vem do lead (texto livre)", (await p.locator("#d-segment").inputValue()) === "Aquários sob medida");

  for (const k of await p.locator("select[id^=g-]").all()) await k.selectOption("3");
  check("score máximo exibido", await p.getByText(/100 pontos/).isVisible());
  await p.locator("#d-objective").fill("Gerar orçamentos qualificados");
  await p.getByRole("button", { name: "Salvar nova versão" }).click();
  await p.getByText("Versão 1 salva.").waitFor({ timeout: 10000 }).catch(() => {});
  check("diagnóstico gravado", count("DIAGNOSIS") === 1);
  await p.getByLabel(/Decisor/).last().check().catch(() => {});

  const fill = async (o) => { for (const [id, v] of Object.entries(o)) await p.locator("#" + id).fill(v); };
  await fill({ "p-objective": "Aumentar orçamentos", "p-diagnosisSummary": "Contatos sem acompanhamento.", "p-paymentMethod": "Pix",
    "s-mediaInvestment": "3000", "s-cpl": "60", "s-conversionRate": "8", "s-capacitySales": "3", "s-avgTicket": "8000", "s-contributionMargin": "40", "t-monthlyFee": "2000" });
  const gerar = p.getByRole("button", { name: "Gerar versão da proposta" });
  check("sem custos não emite proposta", await gerar.isDisabled());
  await fill({ "c-taxRate": "6", "c-gatewayRate": "4", "c-monthlyDirectCost": "100", "c-founderHoursPerMonth": "4", "c-hourRate": "50", "c-setupDirectCost": "0" });
  check("com custos e margem, libera", await gerar.isEnabled());
  await fill({ "t-discount": "1500" });
  check("desconto sem contrapartida bloqueia", await gerar.isDisabled());
  await fill({ "t-reason": "Decisão na reunião" });
  check("desconto com contrapartida e margem libera", await gerar.isEnabled());
  await fill({ "t-monthlyFee": "800", "t-discount": "0" });
  check("abaixo do piso bloqueia", await gerar.isDisabled());
  await fill({ "t-monthlyFee": "2000" });

  await p.getByRole("button", { name: "Modo apresentação" }).click();
  const apresentacao = await p.locator("main, body").first().innerText();
  check("apresentação não mostra custo, margem interna nem preço mínimo", !/preço mínimo|desconto máximo|Custos diretos|Valor da hora/i.test(apresentacao.split("Sair da apresentação")[0].split("cenário de aquisição")[1] || ""));
  check("apresentação limita vendas à capacidade", /capacidade informada/.test(apresentacao));
  await p.getByRole("button", { name: "Sair da apresentação" }).click();

  await gerar.click();
  await p.getByRole("link", { name: /Proposta versão 1/ }).waitFor({ timeout: 15000 }).catch(() => {});
  check("proposta versionada", count("DEAL") === 1);
  const id = PSQL(`select id from public.commercial_records where lead_id='${L}' and kind='DEAL' limit 1`);
  const url = `http://127.0.0.1:${APP}/api/commercial/${id}/pdf`;
  const pdf = await admin.request.get(url);
  check("PDF para ADMIN", pdf.status() === 200 && (await pdf.body()).subarray(0, 4).toString() === "%PDF", `status ${pdf.status()}`);
  check("PDF sem cache público", /no-store/.test(pdf.headers()["cache-control"] || ""));
  const reopened = await openPage(admin, `/crm/${L}/comercial`);
  check("reabre com a última versão preenchida", (await reopened.locator("#t-monthlyFee").inputValue()) === "2000" && (await reopened.locator("#s-conversionRate").inputValue()) === "8");
  check("sem erros de página", p.errors.length === 0 && reopened.errors.length === 0, [...p.errors, ...reopened.errors][0]);

  const anon = await b.newContext();
  const anonPdf = await anon.request.get(url, { maxRedirects: 0 }).catch(() => null);
  check("anônimo não obtém PDF", !anonPdf || !/pdf/.test(anonPdf.headers()["content-type"] || ""), anonPdf && `status ${anonPdf.status()}`);

  const sales = await b.newContext({ viewport: { width: 390, height: 800 } });
  const token = jwt({ role: "authenticated", aud: "authenticated", sub: S, email: "vendas@e2e.test" });
  await sales.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify({ access_token: token, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: S, email: "vendas@e2e.test", aud: "authenticated" } })).toString("base64url"), domain: "127.0.0.1", path: "/" }]);
  const sp = await openPage(sales, `/crm/${L}/comercial`);
  check("SALES vê o diagnóstico", (await sp.locator("#d-objective").inputValue()) === "Gerar orçamentos qualificados");
  check("SALES não vê preço nem proposta", (await sp.locator("#t-monthlyFee").count()) === 0 && (await sp.getByRole("link", { name: /Proposta versão/ }).count()) === 0);
  check("SALES não obtém PDF", (await sales.request.get(url)).status() === 403);
  check("celular sem rolagem horizontal", (await sp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 4);
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
