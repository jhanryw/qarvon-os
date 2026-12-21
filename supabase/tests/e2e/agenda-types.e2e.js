// /agenda/tipos pela interface real: criar → mensagem → listagem → recarregar → editar → desativar/reativar → copiar link → abrir anonimamente.
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://127.0.0.1:${APP}` }).catch(() => {});
  const p = await openPage(ctx, "/agenda/tipos");
  const card = () => p.locator("xpath=//p[contains(.,'Diagnóstico E2E')]/ancestor::div[.//button[normalize-space()='Editar']][1]");
  check("1. página de tipos abre sem erro (só o tipo semeado)", !(await errorScreen(p)) && /Novo tipo de agendamento/.test(await p.locator("body").innerText()));
  await p.getByRole("button", { name: "Novo tipo de agendamento" }).click();
  await p.getByLabel("Nome da reunião").fill("Diagnóstico E2E");
  await p.getByLabel("Endereço público").fill("diagnostico-e2e");
  await p.getByLabel("Descrição").fill("Conversa inicial");
  await p.getByLabel("Responsável").selectOption({ index: 0 });
  await p.getByLabel("Duração (min)").fill("45");
  await p.getByLabel("Fuso horário").fill("America/Sao_Paulo");
  await p.getByLabel("Sábado").check();                       // disponibilidade: habilita sábado
  await p.getByLabel("Intervalo antes (min)").fill("5");
  await p.getByLabel("Intervalo depois (min)").fill("10");
  await p.getByLabel("Intervalo entre horários (min)").fill("15");
  await p.getByLabel("Antecedência mínima (h)").fill("2");
  await p.getByLabel("Limite de dias futuros").fill("60");
  await p.getByLabel("Limite diário (opcional)").fill("8");
  await p.getByLabel("Título do evento").fill("Diagnóstico — {{invitee_name}}");
  await p.getByRole("button", { name: "Salvar" }).click();
  await p.waitForTimeout(2500);
  check("2. salvar não abre tela de erro", !(await errorScreen(p)), (await p.locator("body").innerText()).slice(0, 200));
  check("3. mensagem de sucesso", /Tipo de agendamento salvo/.test(await p.locator("body").innerText()));
  check("4. registro criado no banco", PSQL("select count(*) from booking_types where slug='diagnostico-e2e'") === "1");
  check("5. aparece na listagem", /Diagnóstico E2E/.test(await p.locator("body").innerText()) && /45 min/.test(await p.locator("body").innerText()));
  await p.reload(); await p.waitForLoadState("networkidle");
  check("6. após recarregar, listado e sem erro", !(await errorScreen(p)) && /Diagnóstico E2E/.test(await p.locator("body").innerText()));
  const row = PSQL("select duration_minutes||'|'||slot_interval_minutes||'|'||buffer_before_minutes||'|'||buffer_after_minutes||'|'||min_notice_hours||'|'||max_days_ahead||'|'||daily_limit||'|'||(weekly_hours ? '6')::text from booking_types where slug='diagnostico-e2e'");
  check("7. valores persistidos corretamente", row === "45|15|5|10|2|60|8|true", row);
  // editar
  await card().getByRole("button", { name: "Editar" }).click();
  check("8. edição reabre com os dados salvos", (await p.getByLabel("Duração (min)").inputValue()) === "45" && (await p.getByLabel("Limite diário (opcional)").inputValue()) === "8");
  await p.getByLabel("Duração (min)").fill("30");
  await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(2000);
  check("9. edição salva (30 min) sem erro", !(await errorScreen(p)) && PSQL("select duration_minutes from booking_types where slug='diagnostico-e2e'") === "30");
  // desativar / reativar
  for (const [to, expected] of [[false, "f"], [true, "t"]]) {
    await card().getByRole("button", { name: "Editar" }).click();
    const box = p.getByLabel("Ativo", { exact: true }); to ? await box.check() : await box.uncheck();
    await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(2000);
    check(`10. ${to ? "reativar" : "desativar"}: persistido e sem erro`, !(await errorScreen(p)) && PSQL("select active from booking_types where slug='diagnostico-e2e'") === expected);
  }
  check("11. campo apagado mostra mensagem em português (sem texto do Zod)", await (async () => {
    await card().getByRole("button", { name: "Editar" }).click();
    await p.getByLabel("Duração (min)").fill("");
    await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(1500);
    const t = await p.locator("body").innerText();
    const ok = /Duração \(min\): preenchimento obrigatório\./.test(t) && !/Too small|expected number/i.test(t) && !(await errorScreen(p));
    await p.getByRole("button", { name: "Cancelar" }).click();
    return ok;
  })());
  // copiar link e abrir anonimamente
  await card().getByRole("button", { name: "Copiar link" }).click(); await p.waitForTimeout(500);
  const copied = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check("12. copiar link público", /\/agendar\/diagnostico-e2e$/.test(copied), copied);
  const anon = await (await b.newContext()).newPage();
  await anon.goto(`http://localhost:${APP}/agendar/diagnostico-e2e`); await anon.waitForLoadState("networkidle");
  const txt = await anon.locator("body").innerText();
  check("13. link público abre anonimamente com o nome da reunião", /Diagnóstico E2E/.test(txt) && !/Não foi possível carregar/.test(txt), txt.slice(0, 160));
  check("14. sem erros de JavaScript na página de tipos", p.errors.length === 0, p.errors.join(" | "));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
