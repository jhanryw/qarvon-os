// Worker interno no MESMO entrypoint da imagem de produção: build standalone a partir de um contexto igual ao do
// Docker (sem .env*), arquivos copiados como no Dockerfile e `node server.js` fora da pasta do projeto.
// Só roda quando pedido: E2E_SCRIPTS="standalone-worker" bash supabase/tests/e2e/run.sh   (leva alguns minutos)
const { spawn, execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const { PSQL, check, finish } = require("./browser-helpers");
const keys = require(process.env.E2E_DIR + "/keys.json");
const ROOT = path.join(__dirname, "../../..");
const CTX = path.join(process.env.E2E_DIR, "docker-context"), APP = path.join(process.env.E2E_DIR, "docker-app");
const PORT = 3102, GRAPH = process.env.META_GRAPH_API_BASE, REST = process.env.NEXT_PUBLIC_SUPABASE_URL;
const O = "00000000-0000-0000-0000-000000000001", ACC = "30000000-0000-4000-8000-0000000000a8";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (seconds, fn) => { for (let i = 0; i < seconds * 2; i++) { if (await fn()) return true; await sleep(500); } return false; };
const base = { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1" };
const publicArgs = { NEXT_PUBLIC_SUPABASE_URL: REST, NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
// só as variáveis que a produção já tem hoje (docs/DEPLOY_CHECKLIST.md) + as do Dockerfile; nenhuma das novas
const runtime = {
  ...base, ...publicArgs, NODE_ENV: "production", PORT: String(PORT), HOSTNAME: "0.0.0.0", SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  META_TOKEN_ENCRYPTION_KEY: process.env.META_TOKEN_ENCRYPTION_KEY, META_MARKETING_SYNC_SECRET: "e2e", META_MARKETING_SYNC_INTERVAL_MINUTES: "55",
  INTEGRATION_TOKEN_PEPPER: "e2e", VAPID_PUBLIC_KEY: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
  VAPID_PRIVATE_KEY: "UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls", VAPID_SUBJECT: "mailto:e2e@e2e.test",
  META_GRAPH_API_BASE: GRAPH, // só no teste: aponta a Graph API para a simulação local
};

let logFile = 0;
function start(extra = {}) {
  const log = path.join(process.env.E2E_DIR, `standalone-${++logFile}.log`);
  const child = spawn("node", ["server.js"], { cwd: APP, env: { ...runtime, ...extra } });
  const out = fs.createWriteStream(log);
  child.stdout.pipe(out); child.stderr.pipe(out);
  child.log = log;
  child.exited = new Promise((r) => child.on("exit", (code, signal) => r({ code, signal })));
  return child;
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode) return { code: child.exitCode, signal: child.signalCode, ms: 0 };
  const at = Date.now();
  child.kill("SIGTERM"); // o mesmo sinal do `docker stop`
  const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
  const result = await child.exited;
  clearTimeout(timer);
  return { ...result, ms: Date.now() - at };
}
const up = () => until(30, () => fetch(`http://127.0.0.1:${PORT}/api/health`).then(() => true, () => false));
const cron = () => fetch(`http://127.0.0.1:${PORT}/api/jobs/meta-marketing-sync`, { method: "POST", headers: { authorization: "Bearer e2e" } });
const graph = async (query) => (await fetch(`${GRAPH}/${query}`)).json();
const run = () => PSQL(`select status||'|'||coalesce(chunks_completed,0)||'|'||coalesce(chunks_total,0)||'|'||attempts from public.sync_log where ad_account_id='${ACC}' order by started_at desc limit 1`).split("|");
const reset = () => PSQL(`delete from public.sync_log; delete from public.ad_metrics_daily where ad_account_id='${ACC}'; update public.ad_accounts set last_synced_at=null, sync_requested_at=null, synced_since=null, synced_until=null where id='${ACC}'`);
const request = () => PSQL(`update public.ad_accounts set sync_requested_at=now() where id='${ACC}'`);
const metrics = () => PSQL(`select count(*)||'|'||count(distinct (entity_type, entity_id, date)) from public.ad_metrics_daily where ad_account_id='${ACC}'`).split("|").map(Number);
const repeated = (log) => log.filter((k, i) => log.indexOf(k) !== i);

function buildImage() {
  console.log("# contexto como o do Docker (sem .env*, docs, testes) + build standalone só com os build args do Dockerfile");
  fs.mkdirSync(CTX, { recursive: true });
  execFileSync("rsync", ["-a", "--exclude=node_modules", "--exclude=.next", "--exclude=.git", "--exclude=.claude", "--exclude=.env*", "--exclude=docs", "--exclude=supabase/tests", "--exclude=references", "--exclude=artifacts", `${ROOT}/`, `${CTX}/`]);
  execFileSync("cp", ["-cR", path.join(ROOT, "node_modules"), path.join(CTX, "node_modules")]);
  execFileSync("npm", ["run", "build"], { cwd: CTX, env: { ...base, ...publicArgs, NODE_ENV: "production" }, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync("cp", ["-R", path.join(CTX, ".next/standalone"), APP]);
  execFileSync("cp", ["-R", path.join(CTX, "public"), path.join(APP, "public")]);
  execFileSync("cp", ["-R", path.join(CTX, ".next/static"), path.join(APP, ".next/static")]);
}

(async () => {
  buildImage();
  check("imagem local sem arquivos .env", !fs.readdirSync(APP).some((f) => f.startsWith(".env")));
  const rpc = await fetch(`${REST}/rest/v1/rpc/upsert_meta_marketing_integration`, { method: "POST", headers: { "Content-Type": "application/json", apikey: keys.anon, Authorization: `Bearer ${keys.user}` }, body: JSON.stringify({ p_api_version: "v24.0", p_access_token: "fake-token-e2e", p_encryption_key: process.env.META_TOKEN_ENCRYPTION_KEY, p_active: true }) });
  if (!rpc.ok) throw new Error(`integração: ${rpc.status}`);
  PSQL("update public.ad_accounts set auto_sync_enabled=false, sync_requested_at=null");
  PSQL(`insert into public.clients (id, organization_id, trade_name) values ('30000000-0000-4000-8000-0000000000c2','${O}','Cliente Standalone')`);
  PSQL(`insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values ('${ACC}','${O}','30000000-0000-4000-8000-0000000000c2','act_888','Conta Standalone','BRL','America/Sao_Paulo','ACTIVE')`);
  reset();
  // aviso de lead pendente, gerado direto pelo gatilho: nenhuma requisição ao app participa
  PSQL("delete from public.notification_outbox");
  PSQL(`insert into public.lead_sources (organization_id, name, active) values ('${O}','Standalone', true) on conflict (organization_id, name) do nothing`);
  PSQL(`insert into public.form_sessions (organization_id, form_id, form_version_id, session_key, started_at, contact_name, qualification_status) select organization_id, form_id, id, 'standalone-1', now(), 'Lead Worker', 'qualified' from public.public_form_versions where status='PUBLISHED' and form_id=(select id from public.public_forms where slug='e2e-form')`);
  const lead = PSQL(`select (public._create_lead_with_pipeline_core('${O}', (select id from public.lead_sources where organization_id='${O}' and name='Standalone'), null, null, jsonb_build_object('name','Lead Worker','whatsapp','+5585966660000'))).id`);
  PSQL(`update public.form_sessions set lead_id='${lead}', crm_status='LINKED_NEW' where session_key='standalone-1'`);
  request();

  // motor de avisos: fuso em que agora são ~15h, para o teste não depender do horário em que roda
  const shift = Math.min(14, 15 - new Date().getUTCHours());
  const tz = `Etc/GMT${shift >= 0 ? "-" : "+"}${Math.abs(shift)}`;
  const EC = "30000000-0000-4000-8000-0000000000c3", EA = "30000000-0000-4000-8000-0000000000a9", ECP = "30000000-0000-4000-8000-0000000000b9", ES = "30000000-0000-4000-8000-0000000000d9";
  PSQL(`update public.organizations set timezone='${tz}' where id='${O}'`);
  PSQL(`insert into public.clients (id, organization_id, trade_name, status) values ('${EC}','${O}','Cliente Motor Worker','ACTIVE');
    insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status, auto_sync_enabled, last_synced_at) values ('${EA}','${O}','${EC}','act_999','Conta Motor','BRL','${tz}','ACTIVE', false, now());
    insert into public.sync_log (organization_id, ad_account_id, status, started_at, finished_at) values ('${O}','${EA}','SUCCESS', now() - interval '1 minute', now());
    insert into public.campaigns (id, organization_id, ad_account_id, meta_id, name, status) values ('${ECP}','${O}','${EA}','c-w','C','ACTIVE');
    insert into public.ad_sets (id, organization_id, ad_account_id, campaign_id, meta_id, name, status, optimization_goal) values ('${ES}','${O}','${EA}','${ECP}','s-w','S','ACTIVE','CONVERSATIONS');
    insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend, impressions, clicks, link_clicks, conversations_started)
      select '${O}','${EA}', t.type, t.id::uuid, (now() at time zone '${tz}')::date - i, 'BRL', 100, 10000, 200, 100, case when i = 1 then 5 else 10 end from generate_series(1, 15) i, (values ('AD_SET','${ES}'), ('AD_ACCOUNT','${EA}')) t(type, id);
    insert into public.client_notification_settings (client_id, organization_id, config) values ('${EC}','${O}','{"types":{"DAILY_REPORT":"ON","COST_UP":"ON"}}')`);
  const engine = () => PSQL(`select (select count(*) from public.client_daily_reports where client_id='${EC}' and notified_at is not null)||'|'||(select count(*) from public.notification_occurrences where client_id='${EC}' and notified_at is not null)||'|'||(select count(*) from public.notifications where url like '/clientes/${EC}%' and profile_id in (select id from public.profiles where organization_id='${O}' and role='ADMIN'))`);

  let app;
  try {
    // 1) início automático, sem nenhuma requisição, com as variáveis atuais (intervalo padrão de 60 s)
    await graph("__control?rich=1&delayMs=100");
    const startedAt = Date.now();
    app = start();
    const done = await until(120, () => run()[0] === "SUCCESS");
    check("server.js: worker inicia sozinho e conclui a sincronização sem nenhum acesso", done, run().join("|"));
    check("e processa o aviso pendente", PSQL(`select count(*) from public.notifications where url='/crm?lead=${lead}'`) !== "0" && PSQL("select count(*) from public.notification_outbox where processed_at is null") === "0");
    check("motor: relatório e aviso gerados sem nenhum acesso ao app", await until(90, () => engine() === "1|1|2"), engine());
    console.log(`EVIDÊNCIA início automático: concluído ${Math.round((Date.now() - startedAt) / 1000)} s após subir`);

    // 2) docker stop no meio de uma sincronização + reinício
    await stop(app);
    reset();
    await graph("__control?rich=1&delayMs=1500");
    request();
    app = start();
    check("reinício: nova execução em andamento", await until(120, () => Number(run()[1]) >= 4), run().join("|"));
    const beforeLog = await graph("__log");
    const at = run()[1];
    const stopped = await stop(app);
    check("SIGTERM encerra o processo sem precisar forçar", stopped.signal !== "SIGKILL" && stopped.ms < 10_000, JSON.stringify(stopped));
    console.log(`EVIDÊNCIA encerramento: ${JSON.stringify(stopped)}, parado no lote ${at}/${run()[2]}`);
    await graph("__control?rich=1&delayMs=100");
    app = start();
    const resumedAt = Date.now();
    const resumed = await until(300, () => run()[0] === "SUCCESS");
    check("processo novo retoma e conclui o mesmo registro", resumed && PSQL(`select count(*) from public.sync_log where ad_account_id='${ACC}'`) === "1", run().join("|"));
    const afterLog = await graph("__log");
    check("sem refazer lotes gravados", afterLog.filter((k) => beforeLog.slice(0, Number(at)).includes(k)).length === 0);
    check("sem duplicar métricas", metrics()[0] === 4 * 29 && metrics()[1] === 4 * 29, metrics().join("/"));
    console.log(`EVIDÊNCIA retomada: ${Math.round((Date.now() - resumedAt) / 1000)} s após o reinício (reserva padrão de 120 s)`);
    await stop(app);

    // 3) worker e cron ao mesmo tempo (worker a cada 1 s só para forçar a disputa)
    reset();
    await graph("__control?rich=1&delayMs=300");
    app = start({ BACKGROUND_WORKER_INTERVAL_SECONDS: "1" });
    check("servidor no ar", await up());
    request();
    const calls = [];
    for (let i = 0; i < 6; i++) { calls.push(cron()); await sleep(700); }
    const statuses = (await Promise.all(calls)).map((r) => r.status);
    await until(90, () => run()[0] === "SUCCESS");
    check("cron respondeu sem erro (200, ou 409 quando outro cron já rodava)", statuses.every((s) => s === 200 || s === 409) && statuses.includes(200), statuses.join(","));
    const log = await graph("__log");
    check("nenhum lote consultado duas vezes com worker + cron simultâneos", run()[0] === "SUCCESS" && repeated(log).length === 0, repeated(log).join(","));
    check("um único registro de execução e sem duplicar", PSQL(`select count(*) from public.sync_log where ad_account_id='${ACC}'`) === "1" && metrics()[0] === metrics()[1]);
    await stop(app);

    // 4) BACKGROUND_WORKER=off
    reset();
    await graph("__control?rich=1&delayMs=50");
    app = start({ BACKGROUND_WORKER: "off", BACKGROUND_WORKER_INTERVAL_SECONDS: "1" });
    check("servidor no ar (worker desligado)", await up());
    request();
    await sleep(6000);
    check("BACKGROUND_WORKER=off: nada é processado sozinho", PSQL("select count(*) from public.sync_log") === "0" && (await graph("__log")).length === 0);
    const res = await cron();
    check("e o cron continua processando normalmente", res.status === 200 && (await until(60, () => run()[0] === "SUCCESS")), `${res.status} ${run().join("|")}`);
    await stop(app);

    const logs = Array.from({ length: logFile }, (_, i) => fs.readFileSync(path.join(process.env.E2E_DIR, `standalone-${i + 1}.log`), "utf8")).join("\n");
    const errors = logs.split("\n").filter((l) => /\[worker\]|avisos:|motor:|Cannot find module|server-only|UnhandledPromise|sync: /.test(l));
    check("logs do server.js sem erro do worker ou módulo ausente", errors.length === 0, errors.slice(0, 5).join(" / "));
  } finally {
    if (app) await stop(app);
    await graph("__control");
  }
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
