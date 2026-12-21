// Forms de ponta a ponta pela interface: editor → publicar → link anônimo → qualificado e não qualificado → CRM/Respostas/Agenda/Analytics.
// SIMULADO: GoTrue (sessão local), Google (sem conexão → convite não enviado), Meta (navegador bloqueado; servidor redirecionado ao Graph falso). Todo o resto é o código real.
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const field = (p, label) => p.locator("label", { hasText: new RegExp("^" + label) }).locator("select, input, textarea").first();
const body = (p) => p.locator("body").innerText();
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://127.0.0.1:${APP}` }).catch(() => {});
  PSQL("update booking_types set active=true where slug='diagnostico-e2e'");
  const p = await openPage(ctx, "/forms");
  // criar
  await p.getByPlaceholder("Ex.: Captação ...").pressSequentially("Captação Completa E2E", { delay: 15 });
  check("slug gerado a partir do nome", (await p.getByPlaceholder("meu-formulario").inputValue()) === "captacao-completa-e2e");
  await p.getByRole("button", { name: "Criar formulário" }).click();
  await p.waitForURL(/\/forms\/[0-9a-f-]{36}/, { timeout: 20000 }); await p.waitForLoadState("networkidle"); await p.waitForTimeout(800);
  const formId = p.url().match(/forms\/([0-9a-f-]{36})/)[1];
  check("formulário criado em rascunho", PSQL(`select status from public_forms where id='${formId}'`) === "DRAFT");
  // conteúdo
  await p.getByLabel("Título", { exact: true }).fill("Captação Completa");
  await p.getByLabel("Nicho", { exact: true }).fill("estética");
  await p.getByLabel("Macronicho anunciado").fill("Saúde"); await p.getByLabel("Subnicho anunciado").fill("Estética");
  // pergunta de escolha com alternativa desqualificante
  await p.getByRole("button", { name: "+ Escolha" }).click();
  const perguntas = p.getByLabel("Pergunta", { exact: true });
  await perguntas.last().fill("Qual a sua faixa de investimento?");
  const alts = p.getByLabel("Alternativa");
  await alts.nth(await alts.count() - 2).fill("Acima de 3 mil");
  await alts.nth(await alts.count() - 1).fill("Abaixo de 1 mil");
  await p.locator("label", { hasText: /^desqualifica$/ }).last().locator("input").check();
  await p.getByLabel("Motivo").last().fill("sem-orcamento");
  // campos semânticos / qualificação
  await field(p, "Pergunta da especialidade informada").selectOption({ label: "Qual a sua faixa de investimento?" });
  // CRM, agendamento nativo vinculado ao tipo criado, rastreamento
  await field(p, "Alimenta o CRM").selectOption("yes");
  await field(p, "Agendamento").selectOption("native");
  await field(p, "Tipo de agendamento").selectOption("diagnostico-e2e");
  await field(p, "Pixel ID do dono").fill("123456789012345");
  await p.getByRole("button", { name: "Salvar rascunho" }).click(); await p.waitForTimeout(2000);
  check("rascunho salvo", /Rascunho salvo/.test(await body(p)) && !(await errorScreen(p)), (await p.locator("[role=status]").first().innerText().catch(() => "")).slice(0, 200));
  check("configuração persistida (CRM, tipo nativo, pixel, pergunta)", PSQL(`select count(*) from public_form_versions v join public_forms f on f.id=v.form_id where f.id='${formId}' and v.config::text like '%diagnostico-e2e%' and v.config::text like '%123456789012345%' and v.config::text like '%Qual a sua faixa%'`) !== "0");
  await p.getByRole("button", { name: "Publicar" }).first().click();
  await p.waitForSelector("text=/Publicado\\. Link/", { timeout: 20000 }).catch(() => {});
  const msg = await p.locator("[role=status]").first().innerText().catch(() => "");
  check("publicado com link /f/{slug}", /\/f\/captacao-completa-e2e/.test(msg) && PSQL(`select status from public_forms where id='${formId}'`) === "PUBLISHED", msg.slice(0, 300));
  await p.getByRole("button", { name: "Copiar link público" }).click(); await p.waitForTimeout(400);
  const copied = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check("copiar link público do formulário", /\/f\/captacao-completa-e2e$/.test(copied), copied);
  const URL_PUB = `http://localhost:${APP}/f/captacao-completa-e2e?utm_source=meta&utm_campaign=e2e&fbclid=zz`;

  async function respond(name, phone, option) {
    const pg = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage(); // sessão anônima
    await pg.goto(URL_PUB); await pg.getByText(/COMEÇAR/i).first().click();
    await pg.getByRole("textbox").first().fill(name); await pg.keyboard.press("Enter");
    await pg.locator("input").last().fill(phone); await pg.keyboard.press("Enter");
    await pg.getByText(option).first().click(); await pg.waitForTimeout(2000);
    return pg;
  }
  // 1) QUALIFICADO → lead + agenda nativa
  const q = await respond("Ana Qualificada", "85988880001", "Acima de 3 mil");
  check("qualificado: resposta persistida com UTMs", PSQL("select count(*) from form_sessions where contact_name='Ana Qualificada' and qualification_status='qualified' and attribution_first->>'utm_source'='meta'") === "1");
  check("qualificado: lead criado no CRM", PSQL("select count(*) from leads where name='Ana Qualificada'") === "1");
  await q.getByRole("button", { name: /ESCOLHER MEU HORÁRIO|HORÁRIO/i }).first().click().catch(() => {});
  await q.waitForURL(/\/agendar\/diagnostico-e2e/, { timeout: 15000 }).catch(() => {});
  check("qualificado: segue ao agendamento nativo do tipo vinculado", /\/agendar\/diagnostico-e2e/.test(q.url()), q.url());
  await q.waitForLoadState("networkidle"); await q.waitForTimeout(1500);
  const dayBtn = q.locator("button:not([disabled])").filter({ hasText: /^\d{1,2}$/ }).first();
  await dayBtn.click(); await q.waitForTimeout(1500);
  const slot = q.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first();
  check("qualificado: horários disponíveis exibidos", (await slot.count()) > 0, (await body(q)).slice(0, 200));
  await slot.click(); await q.waitForTimeout(600);
  await q.locator('input[type="email"]').fill("ana@e2e.test");
  await q.getByRole("button", { name: /Confirmar reunião/ }).click(); await q.waitForTimeout(3500);
  check("qualificado: reunião confirmada e ligada à sessão/lead", PSQL("select count(*) from public_bookings where status='CONFIRMED' and invitee_email='ana@e2e.test' and form_session_id is not null and lead_id is not null") === "1");
  check("qualificado: compromisso criado na Agenda", PSQL("select count(*) from appointments a join public_bookings b on b.appointment_id=a.id where b.invitee_email='ana@e2e.test'") === "1");
  const conf = await body(q);
  check("qualificado: UI não afirma convite Google enviado (Google simulado desconectado)", !/convite (foi )?enviado/i.test(conf) || /não|pendente/i.test(conf));
  // 2) NÃO QUALIFICADO → tela de desqualificado, lead preservado, sem agenda
  const d = await respond("Beto Desqualificado", "85988880002", "Abaixo de 1 mil");
  const dt = await body(d);
  check("não qualificado: vê a tela de desqualificado (sem agenda)", /Obrigado pelo interesse/.test(dt) && !/HORÁRIO/i.test(dt), dt.slice(0, 160));
  check("não qualificado: resposta e lead persistidos", PSQL("select count(*) from form_sessions where contact_name='Beto Desqualificado' and qualification_status='disqualified'") === "1" && PSQL("select count(*) from leads where name='Beto Desqualificado'") === "1");
  check("não qualificado: lead marcado NÃO qualificado e sem reunião", PSQL("select note from leads where name='Beto Desqualificado'").includes("NÃO qualificado") && PSQL("select count(*) from public_bookings where invitee_email like 'beto%'") === "0");
  // telas internas
  const crm = await openPage(ctx, "/crm/pipeline");
  const ct = await body(crm);
  check("CRM: pipeline mostra os dois leads", !(await errorScreen(crm)) && /Ana Qualificada/.test(ct) && /Beto Desqualificado/.test(ct), ct.slice(0, 160));
  const resp = await openPage(ctx, `/forms/respostas?form=${formId}`);
  const rt = await body(resp);
  check("Respostas: exibe as duas respostas com status", !(await errorScreen(resp)) && /Ana Qualificada/.test(rt) && /Beto Desqualificado/.test(rt) && /Qualificado/.test(rt) && /Desqualificado/.test(rt), rt.slice(0, 200));
  const ag = await openPage(ctx, "/agenda");
  check("Agenda: compromisso da reunião aparece", !(await errorScreen(ag)) && /Ana Qualificada|Diagnóstico/.test(await body(ag)), (await body(ag)).slice(0, 200));
  const an = await openPage(ctx, `/forms/analytics?form=${formId}`);
  const at = await body(an);
  check("Analytics: carrega sem erro com sessões do formulário", !(await errorScreen(an)) && /Captação Completa E2E|sess|Qualific/i.test(at), at.slice(0, 200));
  check("sem erros de JavaScript nas telas internas", [p, crm, resp, ag, an].every((x) => x.errors.length === 0), [p, crm, resp, ag, an].flatMap((x) => x.errors).join(" | "));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
