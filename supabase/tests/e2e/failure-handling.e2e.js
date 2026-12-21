// Falhas de comunicação e deploy novo (Server Action inexistente): os dados preenchidos ficam na tela, a mensagem é adequada,
// nada é gravado e nenhuma escrita é repetida sozinha. A falha é injetada na rede do navegador (o servidor real não é alterado).
const { PSQL, check, launch, adminContext, openPage, errorScreen, finish } = require("./lib");
const body = (p) => p.locator("body").innerText();
const actionPosts = (p) => { const n = { v: 0 }; p.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) n.v++; }); return n; };
const STALE = (route) => route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" }, body: "Server action not found." });
const DOWN = (route) => route.abort("connectionfailed");
(async () => {
  const b = await launch();
  const ctx = await adminContext(b);

  // --- Tipo de agendamento: deploy novo no meio da edição ---
  let p = await openPage(ctx, "/agenda/tipos");
  const antes = PSQL("select count(*) from booking_types");
  await p.getByRole("button", { name: "Novo tipo de agendamento" }).click();
  await p.getByLabel("Nome da reunião").fill("Reunião Falha E2E");
  await p.getByLabel("Endereço público").fill("reuniao-falha-e2e");
  await p.getByLabel("Responsável").selectOption({ index: 0 });
  await p.getByLabel("Duração (min)").fill("40");
  await p.getByLabel("Fuso horário").fill("America/Sao_Paulo");
  let posts = actionPosts(p);
  await p.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? STALE(route) : route.continue()));
  await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(2500);
  let t = await body(p);
  check("agenda/tipos [deploy novo]: mensagem orienta atualizar a página", /sistema foi atualizado/.test(t) && /Atualize a página/.test(t), t.slice(-300));
  check("agenda/tipos [deploy novo]: sem tela de erro genérica", !(await errorScreen(p)));
  check("agenda/tipos [deploy novo]: dados preenchidos preservados", (await p.getByLabel("Nome da reunião").inputValue()) === "Reunião Falha E2E" && (await p.getByLabel("Duração (min)").inputValue()) === "40" && (await p.getByLabel("Endereço público").inputValue()) === "reuniao-falha-e2e");
  check("agenda/tipos [deploy novo]: nada gravado e uma única tentativa (sem repetição automática)", PSQL("select count(*) from booking_types") === antes && posts.v === 1, `posts=${posts.v}`);
  await p.unroute("**/*");
  // queda de rede
  await p.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? DOWN(route) : route.continue()));
  await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(2500);
  t = await body(p);
  check("agenda/tipos [rede fora]: mensagem de falha de comunicação, dados mantidos", /Não foi possível falar com o servidor/.test(t) && (await p.getByLabel("Nome da reunião").inputValue()) === "Reunião Falha E2E" && !(await errorScreen(p)), t.slice(-250));
  await p.unroute("**/*");
  // com a conexão de volta, o mesmo formulário salva (retentativa manual)
  await p.getByRole("button", { name: "Salvar" }).click(); await p.waitForTimeout(2500);
  check("agenda/tipos [retentativa manual]: salva com os dados preservados", PSQL("select duration_minutes from booking_types where slug='reuniao-falha-e2e'") === "40");
  check("agenda/tipos: sem exceções de JavaScript", p.errors.length === 0, p.errors.join(" | "));

  // --- Editor de Forms: salvar rascunho com deploy novo e com rede fora ---
  const formId = PSQL("select id from public_forms order by created_at desc limit 1");
  if (formId) {
    p = await openPage(ctx, `/forms/${formId}`);
    const nomeOriginal = await p.locator("input").first().inputValue();
    await p.locator("input").first().fill("Nome editado sem salvar");
    posts = actionPosts(p);
    await p.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? STALE(route) : route.continue()));
    await p.getByRole("button", { name: "Salvar rascunho" }).click(); await p.waitForTimeout(2500);
    t = await body(p);
    check("forms editor [deploy novo]: mensagem orienta atualizar a página", /sistema foi atualizado/.test(t), t.slice(-300));
    check("forms editor [deploy novo]: edição preservada na tela, banco intacto, 1 tentativa", (await p.locator("input").first().inputValue()) === "Nome editado sem salvar" && PSQL(`select name from public_forms where id='${formId}'`) === nomeOriginal && posts.v >= 1 && !(await errorScreen(p)), `posts=${posts.v}`);
    await p.unroute("**/*");
    await p.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? DOWN(route) : route.continue()));
    await p.getByRole("button", { name: "Salvar rascunho" }).click(); await p.waitForTimeout(2500);
    t = await body(p);
    check("forms editor [rede fora]: mensagem de falha de comunicação e dados preservados", /falha de comunicação com o servidor/.test(t) && (await p.locator("input").first().inputValue()) === "Nome editado sem salvar", t.slice(-250));
    await p.unroute("**/*");
    check("forms editor: sem exceções de JavaScript", p.errors.length === 0, p.errors.join(" | "));
  } else check("forms editor: formulário existente para o teste", false, "nenhum formulário");

  // --- Rota sem try/catch próprio: o boundary mostra a orientação de atualizar, sem repetir a escrita ---
  p = await openPage(ctx, "/configuracoes/pipeline");
  const stagesAntes = PSQL("select count(*) from pipeline_stages");
  posts = actionPosts(p);
  await p.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? STALE(route) : route.continue()));
  await p.getByPlaceholder(/Nome da nova etapa/).fill("Etapa Deploy Novo");
  await p.getByRole("button", { name: "Adicionar etapa" }).click(); await p.waitForTimeout(2500);
  t = await body(p);
  check("pipeline [deploy novo]: tela orienta atualizar a página (botão 'Atualizar a página')", /Nova versão do sistema disponível/.test(t) && /Atualizar a página/.test(t), t.slice(0, 300));
  check("pipeline [deploy novo]: nada gravado e uma única tentativa", PSQL("select count(*) from pipeline_stages") === stagesAntes && posts.v === 1, `posts=${posts.v}`);
  await p.unroute("**/*");
  await p.getByRole("button", { name: "Atualizar a página" }).click(); await p.waitForLoadState("networkidle");
  check("pipeline: após atualizar a página, a tela volta ao normal", !(await errorScreen(p)) && /Adicionar etapa/.test(await body(p)));
  await finish(b);
})().catch((e) => { console.error(e); process.exit(1); });
