// Página pública de agendamento no navegador: hoje/próxima data, passado, fuso, desktop e celular, confirmação,
// reagendamento e cancelamento. As capturas vão para E2E_SHOTS (padrão artifacts/agendamento).
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright-core");
const { PSQL, check, finish } = require("./browser-helpers");
const APP = process.env.E2E_APP_PORT || 3100, BASE = `http://localhost:${APP}`;
const OUT = process.env.E2E_SHOTS || path.join(__dirname, "../../../artifacts/agendamento");
const TZ = "America/Sao_Paulo";
const key = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const shot = (p, name) => p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  PSQL("truncate public.public_bookings, public.appointments cascade");
  PSQL("update public.organizations set name='Qarvon Media' where id='00000000-0000-0000-0000-000000000001' and not exists (select 1 from public.organizations where name='Qarvon Media')");
  PSQL("update public.profiles set name='Administrador' where email='owner@e2e.test'");
  const setType = (hours) => PSQL(`update public.booking_types set name='Análise Estratégica', timezone='${TZ}', min_notice_hours=0, buffer_after_minutes=10, slot_interval_minutes=30, description='Uma conversa para entender o momento do seu negócio e apontar os próximos passos em aquisição de clientes.', weekly_hours='${hours}'::jsonb where slug='diagnostico'`);
  const week = (from, to) => JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [[from, to]]])));
  const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
  const open = async (viewport) => {
    const p = await (await b.newContext({ viewport, locale: "pt-BR", timezoneId: TZ })).newPage();
    await p.goto(`${BASE}/agendar/diagnostico`);
    await p.locator("[data-date]").first().waitFor({ timeout: 20000 });
    return p;
  };
  const now = new Date(), today = key(now), tomorrow = key(new Date(now.getTime() + 864e5));
  const month = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, month: "long", year: "numeric" }).format(now);

  // 1) hoje com horários
  setType(week("00:00", "23:59"));
  let p = await open({ width: 1280, height: 900 });
  const body = await p.locator("body").innerText();
  check("abre no mês atual, em português", body.toLowerCase().includes(month), month);
  check("nome genérico do responsável não aparece", !body.includes("Administrador") && body.includes("com Qarvon Media"));
  check("fuso amigável", body.includes("Horário de Brasília (GMT-3)"));
  const todayCell = p.locator(`[data-date="${today}"]`);
  const hasToday = await todayCell.isEnabled();
  check("hoje selecionado quando há horário", !hasToday || (await todayCell.getAttribute("aria-pressed")) === "true");
  check("hoje destacado", (await todayCell.getAttribute("aria-current")) === "date");
  const times = await p.locator("button[aria-pressed]", { hasText: /^\d{2}:\d{2}$/ }).allInnerTexts();
  check("horários em 24 h e ordem cronológica", times.length > 0 && JSON.stringify(times) === JSON.stringify([...times].sort()));
  const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  check("nenhum horário passado hoje", !hasToday || times[0] > clock, `${times[0]} x ${clock}`);
  check("dias passados não selecionáveis", (await p.locator("[data-date]").evaluateAll((els, t) => els.filter((e) => e.dataset.date < t && !e.disabled).length, today)) === 0);
  check("mês anterior bloqueado", await p.getByRole("button", { name: "Mês anterior" }).isDisabled());
  check("lista de horários sem rolagem interna", await p.locator("button[aria-pressed]", { hasText: /^\d{2}:\d{2}$/ }).first().evaluate((e) => { let n = e.parentElement; while (n && n !== document.body) { if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return false; n = n.parentElement; } return true; }));
  await shot(p, "01-desktop-hoje-com-horarios");

  // 2) hoje sem horários → próxima data, com aviso
  setType(week("00:00", "00:00"));
  PSQL(`insert into public.booking_type_exceptions (organization_id, booking_type_id, kind, on_date, start_time, end_time) select organization_id, id, 'OVERRIDE', date '${tomorrow}', '09:00', '18:00' from public.booking_types where slug='diagnostico'`);
  setType(week("09:00", "18:00"));
  PSQL(`insert into public.booking_type_exceptions (organization_id, booking_type_id, kind, on_date) select organization_id, id, 'BLOCK', date '${today}' from public.booking_types where slug='diagnostico'`);
  p = await open({ width: 1280, height: 900 });
  check("sem horários hoje: seleciona a próxima data", (await p.locator(`[data-date="${tomorrow}"]`).getAttribute("aria-pressed")) === "true" || tomorrow.slice(0, 7) !== today.slice(0, 7));
  check("e avisa com clareza", (await p.locator("body").innerText()).includes("Não há horários hoje"));
  check("hoje indisponível continua destacado", today.slice(0, 7) !== tomorrow.slice(0, 7) || (await p.locator(`[data-date="${today}"]`).isDisabled()));
  await shot(p, "02-desktop-proxima-data");

  // 3) conflito real com compromisso do responsável some da lista (com intervalo)
  const before = await p.locator("button[aria-pressed]", { hasText: /^\d{2}:\d{2}$/ }).allInnerTexts();
  PSQL(`insert into public.appointments (organization_id, owner_profile_id, title, starts_at, ends_at, status) select organization_id, id, 'Ocupado', timestamp '${tomorrow} 10:00' at time zone '${TZ}', timestamp '${tomorrow} 11:00' at time zone '${TZ}', 'CONFIRMED' from public.profiles where email='owner@e2e.test'`);
  p = await open({ width: 1280, height: 900 });
  const after = await p.locator("button[aria-pressed]", { hasText: /^\d{2}:\d{2}$/ }).allInnerTexts();
  check("conflito de agenda remove os horários", before.includes("10:00") && !after.includes("10:00") && !after.includes("10:30"), after.join(","));
  await p.locator("button", { hasText: "14:00" }).click();
  await shot(p, "03-desktop-horario-selecionado");

  // 4) celular: ordem, sem rolagem horizontal, alvos de toque, confirmação
  const m = await open({ width: 375, height: 740 });
  check("celular sem rolagem horizontal", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const y = async (l) => (await l.boundingBox()).y;
  const slot = m.locator("button", { hasText: "15:00" });
  check("celular: informações, calendário, horários", (await y(m.locator("h1"))) < (await y(m.locator("[data-date]").first())) && (await y(m.locator("[data-date]").last())) < (await y(slot)));
  const small = await m.locator("button:not([disabled])").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 40).length);
  check("celular: alvos de toque de pelo menos 40 px", small === 0, String(small));
  await shot(m, "04-celular-inicial");
  await slot.click();
  await m.getByLabel("Seu nome").fill("Visitante Captura");
  await m.getByLabel("Seu e-mail").fill("captura@e2e.test");
  await shot(m, "05-celular-confirmar");
  await m.getByRole("button", { name: "Confirmar reunião" }).click();
  await m.getByText("Reunião confirmada").waitFor({ timeout: 20000 });
  check("reserva gravada", PSQL("select count(*) from public_bookings where invitee_email='captura@e2e.test' and status='CONFIRMED'") === "1");
  await shot(m, "06-celular-confirmacao");

  // 5) gerenciar: reagendar e cancelar
  await m.getByText("Reagendar ou cancelar").click();
  await m.getByRole("button", { name: "Reagendar", exact: true }).waitFor({ timeout: 20000 });
  await shot(m, "07-celular-gerenciar");
  await m.getByRole("button", { name: "Reagendar", exact: true }).click();
  await m.locator("button", { hasText: "16:00" }).click();
  await shot(m, "08-celular-reagendar");
  await m.getByRole("button", { name: "Confirmar novo horário" }).click();
  await m.getByText(/Reunião reagendada/).waitFor({ timeout: 20000 });
  check("reagendada", PSQL("select reschedule_count from public_bookings where invitee_email='captura@e2e.test'") === "1");
  m.on("dialog", (d) => d.accept());
  await m.getByRole("button", { name: "Cancelar reunião" }).click();
  await m.getByText("Esta reunião foi cancelada.").waitFor({ timeout: 20000 });
  check("cancelada", PSQL("select status from public_bookings where invitee_email='captura@e2e.test'") === "CANCELLED");
  await shot(m, "09-celular-cancelada");

  // restaura o que os outros cenários esperam
  PSQL("delete from public.booking_type_exceptions");
  PSQL("update public.profiles set name='Dono' where email='owner@e2e.test'");
  PSQL("update public.booking_types set name='Diagnóstico', description=null, timezone='America/Fortaleza', weekly_hours='" + week("09:00", "17:00") + "'::jsonb where slug='diagnostico'");
  await b.close();
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
