// Agenda: criar/editar compromisso; Produção: tarefa com captação → gravação agendada (vai à Agenda) → calendário editorial. Simulado: só o login.
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const O = "00000000-0000-0000-0000-000000000001";
const section = async (n, fn) => { try { await fn(); } catch (e) { check(`${n}: executou sem exceção do teste`, false, String(e.message).split("\n")[0].slice(0, 240)); } };
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  PSQL(`insert into clients (organization_id, trade_name, status) values ('${O}','Cliente Agenda E2E','ACTIVE')`);
  if (PSQL(`select count(*) from production_stages where organization_id='${O}'`) === "0") PSQL(`insert into production_stages (organization_id,name,position) values ('${O}','Roteiro',1),('${O}','Gravação',2)`); // etapas definidas em Configurações → Produção
  const cid = PSQL("select id from clients where trade_name='Cliente Agenda E2E'");

  await section("compromisso", async () => {
    const p = await openPage(ctx, `/agenda?date=${tomorrow}`);
    await p.getByRole("button", { name: "Novo compromisso" }).click();
    await p.locator("#title").fill("Reunião de alinhamento E2E");
    await p.locator("#date").fill(tomorrow);
    await p.locator("#startTime").fill("10:00");
    await p.locator("#endTime").fill("11:00");
    await p.locator("#clientId").selectOption({ label: "Cliente Agenda E2E" });
    await p.locator("#location").fill("Sala E2E");
    await p.getByRole("button", { name: "Criar compromisso" }).click(); await p.waitForTimeout(2500);
    check("compromisso: criado (banco) com cliente e horário", PSQL("select count(*) from appointments where title='Reunião de alinhamento E2E' and location='Sala E2E' and client_id is not null") === "1", (await body(p)).slice(0, 200));
    await p.goto(p.url()); await p.waitForLoadState("networkidle");
    check("compromisso: aparece na Agenda do dia", /Reunião de alinhamento E2E/.test(await body(p)) && !(await errorScreen(p)), (await body(p)).slice(0, 200));
    const t0 = PSQL("select extract(epoch from starts_at)::bigint from appointments where title='Reunião de alinhamento E2E'");
    await p.getByText("Reunião de alinhamento E2E").first().click(); await p.waitForTimeout(800);
    await p.getByRole("button", { name: "Editar" }).first().click();
    await p.locator("#title").fill("Reunião de alinhamento E2E (editada)");
    await p.locator("#startTime").fill("14:00"); await p.locator("#endTime").fill("15:00");
    await p.getByRole("button", { name: "Salvar", exact: true }).click(); await p.waitForTimeout(2500);
    const t1 = PSQL("select extract(epoch from starts_at)::bigint from appointments where title='Reunião de alinhamento E2E (editada)'");
    check("compromisso: edição persistida (novo título e horário 4h depois, duração 1h)", t1 !== "" && Number(t1) - Number(t0) === 4 * 3600 && PSQL("select count(*) from appointments where title='Reunião de alinhamento E2E (editada)' and ends_at - starts_at = interval '1 hour'") === "1", `t0=${t0} t1=${t1}`);
  });

  await section("gravação", async () => {
    const p = await openPage(ctx, `/producao/${cid}`);
    await p.getByRole("button", { name: /Nova tarefa/ }).first().click();
    await p.locator("#title").fill("Gravação institucional E2E");
    await p.locator("#contentType").fill("Vídeo");
    await p.locator("#captureDate").fill(tomorrow);
    await p.getByRole("button", { name: /^(Salvar|Criar)/ }).last().click(); await p.waitForTimeout(2500);
    check("produção: tarefa com data de captação criada (banco)", PSQL(`select capture_date::text from production_tasks where title='Gravação institucional E2E'`) === tomorrow, (await body(p)).slice(0, 200));
    const g = await openPage(ctx, "/producao/gravacoes");
    check("gravações: tarefa aparece na agenda de gravações", /Gravação institucional E2E/.test(await body(g)) && !(await errorScreen(g)), (await body(g)).slice(0, 200));
    g.on("dialog", (d) => d.accept());
    await g.getByRole("button", { name: /Definir horário, local e participantes/ }).first().click();
    await g.locator('input[name="location"]').fill("Estúdio E2E");
    await g.locator('input[name="start"]').fill("09:00"); await g.locator('input[name="end"]').fill("12:00");
    await g.getByRole("button", { name: "Salvar na Agenda" }).click(); await g.waitForTimeout(3000);
    check("gravação: virou compromisso na Agenda (banco, vinculado à tarefa)", PSQL("select count(*) from appointments where location='Estúdio E2E'") === "1", (await body(g)).slice(0, 200));
    const a = await openPage(ctx, `/agenda?date=${tomorrow}`);
    check("gravação: compromisso visível na Agenda", /Gravação institucional E2E|Estúdio E2E/.test(await body(a)), (await body(a)).slice(0, 200));
    const c = await openPage(ctx, "/producao/calendario");
    check("calendário editorial: abre e mostra a captação", !(await errorScreen(c)) && /Gravação institucional E2E/.test(await body(c)), (await body(c)).slice(0, 200));
  });
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
