// Tráfego pago pela interface: integração Meta (Graph API SIMULADA em fake-graph.js) → buscar/vincular conta → sincronizar → verba (criar + aporte) → indicadores.
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const O = "00000000-0000-0000-0000-000000000001";
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 240)); } };
const iso = (d) => d.toISOString().slice(0, 10);
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  PSQL(`insert into clients (organization_id, trade_name, status) values ('${O}','Cliente Tráfego E2E','ACTIVE')`);
  const cid = PSQL("select id from clients where trade_name='Cliente Tráfego E2E'");

  await section("integração Meta", async () => {
    const p = await openPage(ctx, "/configuracoes/integracoes/meta-marketing");
    await p.locator("#meta-marketing-api-version").fill("v24.0");
    await p.locator("#meta-marketing-access-token").fill("EAAE2E-token-de-teste");
    await p.locator("#meta-marketing-active").check();
    await p.getByRole("button", { name: "Salvar configuração" }).click(); await p.waitForTimeout(2500);
    console.log("MSGS", JSON.stringify(await p.locator("[role=alert],[role=status]").allInnerTexts()), PSQL("select active::text||coalesce(api_version,'') from meta_marketing_integrations limit 1"));
    check("integração: salva ativa e com token (banco; token nunca em texto)", PSQL(`select active::text from meta_marketing_integrations where organization_id='${O}'`) === "true" && !(await body(p)).includes("EAAE2E-token"), (await body(p)).replace(/\n/g, " | ").slice(-200));
    await p.reload(); await p.waitForLoadState("networkidle");
    await p.getByRole("button", { name: "Buscar contas na Meta" }).click(); await p.waitForTimeout(3500);
    check("contas descobertas na Meta simulada e gravadas (banco)", PSQL("select count(*) from ad_accounts where meta_account_id in ('act_555','555')") === "1", (await body(p)).replace(/\n/g, " | ").slice(-300));
    await p.reload(); await p.waitForLoadState("networkidle");
    await p.locator("select").filter({ hasText: "Selecione..." }).first().selectOption({ label: "Cliente Tráfego E2E" });
    await p.getByRole("button", { name: "Vincular" }).first().click(); await p.waitForTimeout(2500);
    check("conta vinculada ao cliente (banco)", PSQL(`select count(*) from ad_accounts where client_id='${cid}'`) === "1", (await body(p)).replace(/\n/g, " | ").slice(-200));
    await p.reload(); await p.waitForLoadState("networkidle");
    await p.getByRole("button", { name: "Sincronizar agora" }).first().click(); await p.waitForTimeout(500);
    const msg = await body(p);
    check("sync: interface confirma que foi solicitada (sem esperar a Meta)", /Atualização solicitada/.test(msg), msg.slice(0, 300));
    for (let i = 0; i < 30 && PSQL(`select count(*) from ad_metrics_daily m join ad_accounts a on a.id=m.ad_account_id where a.client_id='${cid}'`) === "0"; i++) await p.waitForTimeout(1000);
    check("sync: processamento em segundo plano gravou métricas diárias (banco)", Number(PSQL(`select count(*) from ad_metrics_daily m join ad_accounts a on a.id=m.ad_account_id where a.client_id='${cid}'`)) > 0);
    check("sync: estado final — última sincronização preenchida e solicitação limpa", PSQL(`select (last_synced_at is not null)::text||'/'||(sync_requested_at is null)::text from ad_accounts where client_id='${cid}'`) === "true/true", PSQL(`select l.status||' '||coalesce(l.error,'') from sync_log l join ad_accounts a on a.id=l.ad_account_id where a.client_id='${cid}' order by l.started_at desc limit 1`));
    check("sync: histórico (sync_log) com execução concluída", PSQL(`select count(*) from sync_log l join ad_accounts a on a.id=l.ad_account_id where a.client_id='${cid}' and l.status = 'SUCCESS'`) !== "0" );
    await p.reload(); await p.waitForLoadState("networkidle");
  });

  await section("verba", async () => {
    const p = await openPage(ctx, `/trafego-pago/${cid}`);
    check("tráfego do cliente abre sem erro e mostra gasto sincronizado", !(await errorScreen(p)), (await body(p)).replace(/\n/g, " | ").slice(-200));
    const gasto = PSQL(`select coalesce(sum(spend),0)::text from ad_metrics_daily m join ad_accounts a on a.id=m.ad_account_id where a.client_id='${cid}' and m.entity_type='AD_ACCOUNT'`);
    const hoje = new Date(); const ini = iso(new Date(hoje.getTime() - 5 * 864e5)); const fim = iso(new Date(hoje.getTime() + 20 * 864e5));
    await p.getByRole("button", { name: "Novo período" }).click();
    await p.locator("label", { hasText: "Conta Meta E2E" }).locator("input[type=checkbox]").check();
    await p.locator("#budget-starts-at").fill(ini); await p.locator("#budget-ends-at").fill(fim);
    await p.locator("#budget-planned-amount").fill("5000");
    await p.getByRole("button", { name: "Criar período" }).click(); await p.waitForTimeout(2500);
    check("verba: período criado (banco, numeric) e listado", PSQL(`select planned_amount::text from budget_periods where client_id='${cid}'`) === "5000.00", (await body(p)).replace(/\n/g, " | ").slice(-300));
    await p.locator('input[id^="adjustment-"]').first().fill("1500");
    await p.getByRole("button", { name: /Registrar aporte|Adicionar aporte|Aporte/ }).last().click(); await p.waitForTimeout(2500);
    check("verba: aporte extra registrado no período (banco, numeric)", PSQL(`select extra_adjustments::text from budget_periods where client_id='${cid}'`) === "1500.00", (await body(p)).replace(/\n/g, " | ").slice(-300));
    await p.reload(); await p.waitForLoadState("networkidle");
    const vt = (await body(p)).replace(/\n/g, " | ");
    check("verba: indicadores conferem (total 5.000+1.500, consumido = gasto sincronizado 6 dias×10, saldo = total − consumido)", /Verba total: R\$\s6\.500,00/.test(vt) && /Consumido: R\$\s60,00/.test(vt) && /Saldo: R\$\s6\.440,00/.test(vt), vt.slice(vt.indexOf("Controle de verba"), vt.indexOf("Controle de verba") + 500));
    check("verba: sem tela de erro após operações", !(await errorScreen(p)) && p.errors.length === 0, p.errors.join(" | "));
    console.log("gasto sincronizado:", gasto);
  });
  await section("performance", async () => {
    // rotina real de produção do relatório: o job meta-marketing-sync (autenticado por segredo) sincroniza e avalia
    const r = await ctx.request.post(`http://127.0.0.1:${require("./lib").APP}/api/jobs/meta-marketing-sync`, { headers: { authorization: "Bearer e2e" } });
    const j = await r.json().catch(() => ({}));
    check("performance: job real executa e responde sucesso", r.status() === 200 && j.success === true, `${r.status()} ${JSON.stringify(j).slice(0, 200)}`);
    const p = await openPage(ctx, "/trafego-pago/performance");
    await p.getByText("Parâmetros globais").click();
    // 1) valor inválido: tolerância acima do crítico → mensagem clara, nada gravado
    await p.locator("label", { hasText: /^Tolerância/ }).locator("input").fill("45");
    await p.getByRole("button", { name: "Salvar", exact: true }).click(); await p.waitForTimeout(2000);
    check("performance: tolerância > crítico é recusada com mensagem que nomeia os campos", /Crítico acima de \(%\) precisa ser maior que a Tolerância/.test(await body(p)));
    // 2) válido + horário do relatório cedo para o relatório do dia existir
    await p.locator("label", { hasText: /^Tolerância/ }).locator("input").fill("25");
    await p.locator("label", { hasText: /^Horário do relatório/ }).locator("input").fill("00:00");
    await p.getByRole("button", { name: "Salvar", exact: true }).click(); await p.waitForTimeout(2500);
    check("performance: parâmetros válidos salvos (banco)", PSQL(`select tolerance_pct::text||'/'||report_time::text from performance_settings where organization_id='${O}'`).startsWith("25"), (await body(p)).replace(/\n/g, " | ").slice(-200));
    const r2 = await ctx.request.post(`http://127.0.0.1:${require("./lib").APP}/api/jobs/meta-marketing-sync`, { headers: { authorization: "Bearer e2e" } });
    check("performance: job roda de novo após o horário configurado", r2.status() === 200 || r2.status() === 409, String(r2.status()));
    check("performance: relatório do dia gravado (banco)", Number(PSQL(`select count(*) from performance_reports where organization_id='${O}'`)) >= 1);
    await p.reload(); await p.waitForLoadState("networkidle");
    const t0 = (await body(p)).replace(/\n/g, " | ");
    check("performance: página carrega o relatório sem erro", !(await errorScreen(p)) && !/Relatórios indisponíveis/.test(t0), t0.slice(0, 400));
    // Confronto com o que foi efetivamente sincronizado: o relatório soma o nível AD_ACCOUNT (nunca campanha+conjunto) de contas com dado fresco.
    const rep = JSON.parse(PSQL(`select data::text from performance_reports where organization_id='${O}' order by revision desc limit 1`));
    const acc = (rep.accounts ?? []).filter((a) => a.fresh);
    const esperado = acc.reduce((t, a) => t + Number(PSQL(`select coalesce(sum(spend),0) from ad_metrics_daily where ad_account_id='${a.id}' and entity_type='AD_ACCOUNT' and date='${a.yesterday}'`)), 0);
    const moeda = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
    console.log("relatório: contas frescas", acc.length, "gasto sincronizado ontem", esperado, "summary", JSON.stringify(rep.summary ?? null).slice(0, 200));
    check("performance: há conta fresca no relatório (dado sincronizado de ontem)", acc.length >= 1 && esperado > 0, JSON.stringify(rep.accounts ?? null).slice(0, 300));
    check("performance: gasto sincronizado de ontem no banco = 10,00 (insights simulados)", esperado === 10 * acc.length, String(esperado));
    check('performance: "Investido ontem" exibido = soma sincronizada no banco', t0.replace(/\s/g, " ").includes(`Investido ontem | ${moeda(esperado)}`), t0.slice(t0.indexOf("Investido ontem"), t0.indexOf("Investido ontem") + 60));
    check('performance: "Clientes monitorados" exibido = valor gravado no relatório', new RegExp(`Clientes monitorados \\| ${rep.summary?.monitored}\\b`).test(t0), String(rep.summary?.monitored));
    check("performance: total do relatório gravado = soma sincronizada", Math.abs(Object.values(rep.summary?.spendYesterday ?? {}).reduce((t, v) => t + Number(v), 0) - esperado) < 0.005, JSON.stringify(rep.summary?.spendYesterday));
    await p.getByText("Parâmetros globais").click();
    check("performance: parâmetro reaparece após recarregar", (await p.locator("label", { hasText: /^Tolerância/ }).locator("input").inputValue()).startsWith("25"));
    await p.getByRole("button", { name: /Reavaliar esta data/ }).click(); await p.waitForTimeout(3000);
    check("performance: reavaliação gera nova revisão do relatório (histórico preservado)", Number(PSQL(`select max(revision) from performance_reports where organization_id='${O}'`)) >= 2, (await body(p)).replace(/\n/g, " | ").slice(-200));
  });
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
