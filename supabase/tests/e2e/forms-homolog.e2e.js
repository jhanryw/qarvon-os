// Homologação do Forms: formulário antigo sem agendamento → edição → publicação (Pixel/CAPI) → /cirurgia e /f/cirurgia → agendamento.
// SIMULADO: GoTrue e a Meta (Graph falso + Pixel do navegador bloqueado). Requer agenda-types antes (cria o tipo).
const fs = require("fs");
const { APP, PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const field = (p, label) => p.locator("label", { hasText: new RegExp("^" + label) }).locator("select, input, textarea").first();
const PX = "123456789012345", OTHER = "999999999999999";
const ADMIN = "select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',false);";
const integration = (pixel, active) => PSQL(`${ADMIN} select active from upsert_meta_integration('${pixel}','token-e2e','e2e-test-key-not-a-secret','TCV',${active})`);

(async () => {
  const b = await launch();
  const ctx = await adminContext(b);
  PSQL("update booking_types set active=true where slug='diagnostico-e2e'");
  // formulário publicado "antigo": sem a chave scheduling, com o texto padrão da época
  const cfg = JSON.stringify({ id: "cirurgia", slug: "cirurgia", niche: "cirurgia", version: "draft",
    theme: { primaryColor: "#111827", primaryColorHover: "#374151", onPrimaryColor: "#ffffff" },
    cover: { headline: "Cirurgia", subtitle: "", bullets: [], qualificationFooter: "", buttonText: "COMEÇAR" },
    questions: [{ id: "name", type: "text", question: "Qual é o seu nome?", minLength: 2, maxLength: 80 }, { id: "whatsapp", type: "phone", question: "Qual é o seu WhatsApp?", defaultCountry: "BR" }],
    disqualifiedScreen: { title: "Obrigado", body: "Obrigado." },
    qualifiedScreen: { title: "Tudo certo!", body: "Escolha o melhor horário para conversarmos.", buttonText: "ESCOLHER MEU HORÁRIO" } });
  PSQL(`${ADMIN} select create_public_form('cirurgia','Cirurgia Plástica','${cfg}'::jsonb)`);
  const formId = PSQL("select id from public_forms where slug='cirurgia'");
  PSQL(`${ADMIN} select publish_form_draft('${formId}', (select content_hash from public_form_versions where form_id='${formId}' and status='DRAFT'))`);

  async function respond(visitor, url, name, phone) {
    const pg = await visitor.newPage(); pg.errors = []; pg.on("pageerror", (e) => pg.errors.push(String(e)));
    await pg.goto(url); await pg.getByText(/COMEÇAR/i).first().click();
    await pg.getByRole("textbox").first().fill(name); await pg.keyboard.press("Enter");
    await pg.locator("input").last().fill(phone); await pg.keyboard.press("Enter");
    return pg;
  }
  const anon = () => b.newContext({ viewport: { width: 390, height: 800 } });

  const oldVisitor = await anon();
  const o = await respond(oldVisitor, `http://localhost:${APP}/cirurgia`, "Olga Antiga", "85977770000");
  await o.waitForTimeout(3000);
  check("antigo sem agenda: não promete horário sem ação", /Entraremos em contato/.test(await body(o)) && !/Escolha o melhor horário/.test(await body(o)), (await body(o)).slice(0, 200));
  check("antigo: resposta e lead persistidos", PSQL("select count(*) from form_sessions s join leads l on l.id=s.lead_id where s.contact_name='Olga Antiga'") === "1");
  await o.close();

  // causa raiz: a leitura direta que a publicação fazia volta vazia mesmo com a integração correta (RLS sem policy)
  integration(PX, true);
  check("causa raiz: SELECT direto em meta_integrations como authenticated volta vazio", PSQL(`${ADMIN} set role authenticated; select count(*) from meta_integrations`).split("\n").pop() === "0" && PSQL("select count(*) from meta_integrations") === "1");

  // edição pela interface: vincular tipo, Pixel e CAPI
  const p = await openPage(ctx, `/forms/${formId}`);
  await field(p, "Agendamento").selectOption("native");
  await field(p, "Tipo de agendamento").selectOption("diagnostico-e2e");
  await field(p, "Pixel ID do dono").fill(PX);
  for (const label of ["Lead — contato", "QualifiedLead", "Schedule —"]) await p.locator("label", { hasText: label }).locator("input").check();
  const publish = async () => {
    await p.getByRole("button", { name: "Publicar" }).first().click(); await p.waitForTimeout(3500);
    return p.locator("body").innerText();
  };
  const published = () => PSQL(`select v.version_number||':'||coalesce(v.config->'scheduling'->>'mode','-') from public_forms f join public_form_versions v on v.id=f.published_version_id where f.id='${formId}'`);
  integration(OTHER, true);
  let t = await publish();
  check("Pixel divergente: bloqueado com mensagem de divergência", /é diferente do Pixel da integração/.test(t) && published() === "1:-", published());
  check("publicação bloqueada deixa o público na versão antiga (liga os problemas 1 e 2)", published() === "1:-");
  integration(PX, false);
  t = await publish();
  check("integração inativa: mensagem própria", /está inativa/.test(t) && published() === "1:-");
  integration(PX, true);
  t = await publish();
  check("Pixel igual + integração ativa + CAPI ligada: publica", /Publicado\. Link/.test(t) && published() === "2:native", `${published()} ${t.slice(-300)}`);

  // visitante que já tinha concluído a versão antiga no mesmo navegador
  const back = await oldVisitor.newPage(); await back.goto(`http://localhost:${APP}/cirurgia`); await back.waitForTimeout(4000);
  const fallback = back.getByRole("link", { name: "Agendar pela página de horários" });
  check("sessão antiga: erro oferece alternativa funcional", (await fallback.count()) === 1, (await body(back)).slice(0, 200));
  if (await fallback.count()) { await fallback.click(); await back.waitForURL(/\/agendar\/diagnostico-e2e/, { timeout: 15000 }).catch(() => {}); await back.waitForLoadState("networkidle"); }
  check("alternativa abre a agenda", /\/agendar\/diagnostico-e2e/.test(back.url()) && !/não está disponível/.test(await body(back)), back.url());

  for (const [path, name, phone, email] of [["/cirurgia", "Rita Raiz", "85977770001", "rita@e2e.test"], ["/f/cirurgia", "Fabio Efe", "85977770002", "fabio@e2e.test"]]) {
    const v = await anon();
    const q = await respond(v, `http://localhost:${APP}${path}`, name, phone);
    await q.waitForURL(/\/agendar\/diagnostico-e2e\?s=/, { timeout: 20000 }).catch(() => {});
    check(`${path}: redireciona automaticamente ao agendamento`, /\/agendar\/diagnostico-e2e\?s=[0-9a-f]{64}/.test(q.url()), q.url());
    check(`${path}: resposta persistida e lead no CRM`, PSQL(`select count(*) from form_sessions s join leads l on l.id=s.lead_id where s.contact_name='${name}' and s.qualification_status='qualified'`) === "1");
    await q.waitForLoadState("networkidle"); await q.waitForTimeout(1500);
    await q.locator("button:not([disabled])").filter({ hasText: /^\d{1,2}$/ }).first().click(); await q.waitForTimeout(1500);
    const slot = q.locator("button", { hasText: /^\d{2}:\d{2}$/ }).first();
    check(`${path}: exibe horários`, (await slot.count()) > 0, (await body(q)).slice(0, 200));
    await slot.click(); await q.waitForTimeout(600);
    await q.locator('input[type="email"]').fill(email);
    await q.getByRole("button", { name: /Confirmar reunião/ }).click(); await q.waitForTimeout(3500);
    check(`${path}: agendamento confirmado e ligado ao lead`, PSQL(`select count(*) from public_bookings where status='CONFIRMED' and invitee_email='${email}' and form_session_id is not null and lead_id is not null`) === "1");
  }
  await new Promise((r) => setTimeout(r, 2000));
  const graph = fs.readFileSync(`${process.env.E2E_DIR}/graph.log`, "utf8");
  check("CAPI ligada chega ao Graph SIMULADO (Lead, QualifiedLead, Schedule)", new RegExp(`CAPI ${PX} .*Lead`).test(graph) && /QualifiedLead/.test(graph) && /Schedule/.test(graph), graph.slice(-400));

  const nav = await openPage(ctx, "/forms");
  const labels = await nav.locator("a.border-b-2").allInnerTexts();
  check("navegação: Formulários, Analytics, Respostas sem duplicidade", labels.join("|") === "Formulários|Analytics|Respostas", labels.join("|"));
  const an = await openPage(ctx, "/forms/analytics");
  check("Analytics carrega", !(await errorScreen(an)));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
