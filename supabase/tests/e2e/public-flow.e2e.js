const { chromium } = require("playwright-core");
const { execSync } = require("child_process");
const PSQL = (q) => execSync(`psql -h ${process.env.E2E_DIR} -p ${process.env.E2E_PG_PORT} -U postgres -d e2e -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const ok = []; const check = (n, c) => { ok.push([n, !!c]); console.log((c ? "PASS " : "FAIL ") + n); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } }); // celular, sessão anônima

  async function run(name, phone, option, label) {
    const c2 = await b.newContext({ viewport: { width: 390, height: 800 } });
    const pg = await c2.newPage();
    await pg.goto("http://localhost:" + (process.env.E2E_APP_PORT || 3100) + "/f/e2e-form?utm_source=meta&utm_campaign=jan27&fbclid=abc");
    await pg.getByText("Começar").first().click();
    await pg.getByRole("textbox").first().fill(name); await pg.keyboard.press("Enter");
    await pg.locator('input[type="tel"], input[inputmode="tel"], input').last().fill(phone); await pg.keyboard.press("Enter");
    await pg.getByText(option).first().click();
    await pg.waitForTimeout(1500);
    console.log(label, "TELA:", (await pg.locator("body").innerText()).replace(/\n/g, " | ").slice(0, 160));
    return pg;
  }
  // 1) qualificado → agenda
  const pg = await run("Ana E2E", "85999990001", "Acima de 3 mil", "qualificado");
  const sess = PSQL("select qualification_status||'/'||crm_status||'/'||coalesce(attribution_first->>'utm_source','')||'/'||coalesce(attribution_first->>'fbclid','') from form_sessions where contact_name='Ana E2E'");
  console.log("sessao:", sess);
  check("resposta persistida (qualificada) com UTMs", PSQL("select count(*) from form_sessions where contact_name='Ana E2E' and qualification_status='qualified' and attribution_first->>'utm_source'='meta' and attribution_first->>'fbclid'='abc'") === "1");
  check("lead criado (qualificado)", PSQL("select count(*) from leads where name='Ana E2E'") === "1");
  await pg.getByRole("button", { name: /Agendar/ }).first().click().catch(() => {});
  await pg.waitForURL(/agendar/, { timeout: 15000 }).catch(() => {});
  console.log("URL:", pg.url().replace(/s=[^&]+/, "s=<token>"));
  check("redirecionou ao agendamento nativo (sem Cal.com)", /localhost:\d+\/agendar\/diagnostico/.test(pg.url()));
  await pg.waitForTimeout(2000);
  console.log("AGENDA:", (await pg.locator("body").innerText()).replace(/\n/g, " | ").slice(0, 300));
  await pg.screenshot({ path: process.env.E2E_DIR + "/agenda.png" });
  await pg.getByRole("button", { name: "22", exact: true }).click();
  await pg.waitForTimeout(1500);
  const slots = await pg.locator("button:not([disabled])").allInnerTexts(); console.log("SLOTS:", slots.join(",").slice(0, 200));
  await pg.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first().click();
  await pg.waitForTimeout(800);
  console.log("FORM:", (await pg.locator("body").innerText()).replace(/\n/g, " | ").slice(-300));
  await pg.locator('input[type="email"]').fill("visitante@e2e.test");
  await pg.getByRole("button", { name: /Confirmar reunião/ }).click();
  await pg.waitForTimeout(3000);
  const conf = (await pg.locator("body").innerText()).replace(/\n/g, " | ");
  console.log("CONFIRMACAO:", conf.slice(0, 400));
  console.log("URLC:", pg.url().replace(/[0-9a-f]{64}/, "<tok>"));
  check("reserva confirmada gravada", PSQL("select count(*) from public_bookings where status='CONFIRMED' and invitee_email='visitante@e2e.test'") === "1");
  check("compromisso criado na Agenda", PSQL("select count(*) from appointments a join public_bookings b on b.appointment_id=a.id where b.invitee_email='visitante@e2e.test'") === "1");
  check("reserva ligada à sessão e ao lead", PSQL("select count(*) from public_bookings where form_session_id is not null and lead_id is not null and invitee_email='visitante@e2e.test'") === "1");
  console.log("SYNC:", PSQL("select sync_status||' / '||coalesce(left(sync_error,80),'') from public_bookings where invitee_email='visitante@e2e.test'"));
  check("sem Google conectado, a UI NÃO afirma que o convite foi enviado", !/convite (foi )?enviado/i.test(conf) || /não|pendente/i.test(conf));
  // reagendar e cancelar pelo link opaco
  await pg.getByText("Reagendar ou cancelar").click(); await pg.waitForTimeout(2000);
  console.log("GERENCIAR:", (await pg.locator("body").innerText()).replace(/\n/g, " | ").slice(0, 200), pg.url().replace(/[A-Za-z0-9_-]{30,}/, "<tok>"));
  const btns = await pg.locator("button:not([disabled])").allInnerTexts(); console.log("BTNS:", btns.join(",").slice(0, 150));
  await pg.getByRole("button", { name: /Reagendar/ }).first().click().catch(() => {}); await pg.waitForTimeout(1500);
  await pg.getByRole("button", { name: "23", exact: true }).click().catch(() => {}); await pg.waitForTimeout(1200);
  await pg.locator("button", { hasText: /^\d{2}:\d{2}$/ }).nth(2).click().catch(() => {}); await pg.waitForTimeout(500);
  await pg.getByRole("button", { name: /Confirmar/ }).click().catch(() => {}); await pg.waitForTimeout(2500);
  check("reagendamento registrado (mesma reserva, novo horário)", PSQL("select count(*) from public_bookings where invitee_email='visitante@e2e.test' and reschedule_count=1 and status='CONFIRMED'") === "1");
  const manageUrl = pg.url();
  await pg.goto(manageUrl); await pg.waitForTimeout(1500);
  pg.on("dialog", (d) => d.accept()); await pg.getByRole("button", { name: "Cancelar reunião" }).click(); await pg.waitForTimeout(2500);
  console.log("CANCEL1:", (await pg.locator("body").innerText()).replace(/\n/g, " | ").slice(0, 250));
  const cb = await pg.locator("button:not([disabled])").allInnerTexts(); console.log("CBTNS:", cb.join(","));
  await pg.getByRole("button", { name: /Sim|Confirmar cancelamento|Cancelar reunião/ }).last().click().catch(() => {}); await pg.waitForTimeout(2500);
  check("cancelamento registrado", PSQL("select count(*) from public_bookings where invitee_email='visitante@e2e.test' and status='CANCELLED'") === "1");
  // 2) desqualificado → lead mesmo assim
  const pd = await run("Beto E2E", "85999990002", "Abaixo de 1 mil", "desqualificado");
  check("desqualificado concluído vira lead", PSQL("select count(*) from leads where name='Beto E2E'") === "1");
  check("nota do lead marca NÃO qualificado", PSQL("select note from leads where name='Beto E2E'").includes("NÃO qualificado"));
  await b.close();
  if (ok.some(([, v]) => !v)) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
