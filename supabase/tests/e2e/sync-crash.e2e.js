// Interrupção REAL: o processo do app é morto (SIGKILL) no meio de uma sincronização; um processo novo retoma do
// último lote gravado, sem ninguém com o OS aberto e sem duplicar nem perder métricas.
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const { createRequire } = require("module");
const { PSQL, check, finish, session } = require("./browser-helpers");
const keys = require(process.env.E2E_DIR + "/keys.json");
const ROOT = path.join(__dirname, "../../..");
const PORT = 3101, GRAPH = process.env.META_GRAPH_API_BASE, REST = process.env.NEXT_PUBLIC_SUPABASE_URL;
const O = "00000000-0000-0000-0000-000000000001";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpc = async (fn, args) => {
  const res = await fetch(`${REST}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "Content-Type": "application/json", apikey: keys.anon, Authorization: `Bearer ${keys.user}` }, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`);
};

function startApp(log) {
  const child = spawn("npx", ["next", "start", "-p", String(PORT)], {
    cwd: ROOT, detached: true,
    env: { ...process.env, NODE_OPTIONS: `--require ${process.env.E2E_DIR}/meta-stub.js`, BACKGROUND_WORKER_INTERVAL_SECONDS: "1", META_SYNC_LEASE_SECONDS: "6" },
  });
  const out = fs.createWriteStream(path.join(process.env.E2E_DIR, log));
  child.stdout.pipe(out); child.stderr.pipe(out);
  return child;
}
const kill = (child) => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* já morreu */ } };
const up = async () => { for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PORT}/login`); return true; } catch { await sleep(500); } } return false; };

(async () => {
  await rpc("upsert_meta_marketing_integration", { p_api_version: "v24.0", p_access_token: "fake-token-e2e", p_encryption_key: process.env.META_TOKEN_ENCRYPTION_KEY, p_active: true });
  PSQL("delete from public.sync_log");
  PSQL("update public.ad_accounts set auto_sync_enabled=false, sync_requested_at=null");
  PSQL(`insert into public.clients (id, organization_id, trade_name) values ('30000000-0000-4000-8000-0000000000c1','${O}','Cliente Interrupção')`);
  PSQL(`insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values ('30000000-0000-4000-8000-0000000000a7','${O}','30000000-0000-4000-8000-0000000000c1','act_777','Conta Interrupção','BRL','America/Sao_Paulo','ACTIVE')`);
  const ACC = "30000000-0000-4000-8000-0000000000a7";
  await fetch(`${GRAPH}/__control?rich=1&delayMs=900`);

  let app = startApp("crash-a.log");
  let second;
  try {
    check("primeiro processo no ar", await up());
    PSQL(`update public.ad_accounts set sync_requested_at=now() where id='${ACC}'`); // só o pedido: ninguém chama nada
    const state = () => PSQL(`select status||'|'||coalesce(chunks_completed,0)||'|'||coalesce(chunks_total,0)||'|'||attempts||'|'||coalesce(last_error,'') from public.sync_log where ad_account_id='${ACC}'`).split("|");
    let s = [];
    for (let i = 0; i < 80; i++) { await sleep(400); s = state(); if (Number(s[1]) >= 6) break; }
    check("worker interno executa sem ninguém no sistema", s[0] === "RUNNING" && Number(s[1]) >= 6, s.join("|"));
    const metricsBefore = Number(PSQL(`select count(*) from public.ad_metrics_daily where ad_account_id='${ACC}'`));
    const doneBefore = Number(s[1]);
    const logBefore = await (await fetch(`${GRAPH}/__log`)).json();
    kill(app);
    await sleep(1500);
    check("processo morto de verdade", !(await fetch(`http://127.0.0.1:${PORT}/login`).then(() => true, () => false)));
    const dead = state();
    check("execução fica em andamento com o progresso salvo", dead[0] === "RUNNING" && Number(dead[1]) >= doneBefore, dead.join("|"));
    check("período ainda não marcado como sincronizado", PSQL(`select coalesce(last_synced_at::text,'-')||'|'||coalesce(synced_until::text,'-') from public.ad_accounts where id='${ACC}'`) === "-|-");
    console.log(`EVIDÊNCIA antes da morte: ${dead[1]}/${dead[2]} lotes, ${metricsBefore} linhas de métrica`);

    await fetch(`${GRAPH}/__control?rich=1&delayMs=300`);
    second = startApp("crash-b.log");
    check("segundo processo no ar", await up());
    for (let i = 0; i < 100; i++) { await sleep(500); s = state(); if (s[0] !== "RUNNING") break; }
    check("retomou e concluiu sozinho", s[0] === "SUCCESS" && s[1] === s[2], s.join("|"));
    check("uma única execução (mesmo registro, retomado)", PSQL(`select count(*) from public.sync_log where ad_account_id='${ACC}'`) === "1");
    const logAfter = await (await fetch(`${GRAPH}/__log`)).json();
    const repeated = logAfter.filter((k) => logBefore.slice(0, doneBefore).includes(k));
    check("não refez os lotes já gravados", repeated.length === 0, repeated.join(","));
    const [rows, distinct, spendOk, days] = PSQL(`select count(*)||'|'||count(distinct (entity_type, entity_id, date))||'|'||bool_and(spend=10)||'|'||count(distinct date) from public.ad_metrics_daily where ad_account_id='${ACC}'`).split("|");
    check("sem duplicar", rows === distinct && spendOk === "true", `${rows}/${distinct}`);
    check("sem perder: conta, campanha, conjunto e anúncio com todos os dias", Number(rows) === 4 * Number(days) && Number(days) === 29, `${rows} linhas, ${days} dias`);
    check("período efetivamente sincronizado registrado", PSQL(`select (last_synced_at is not null and synced_until is not null)::text from public.ad_accounts where id='${ACC}'`) === "true");
    console.log(`EVIDÊNCIA depois: ${s[1]}/${s[2]} lotes, ${rows} linhas, ${logAfter.length} chamadas após o reinício`);

    const { chromium } = createRequire(process.env.E2E_DIR + "/node_modules/")("playwright-core");
    const b = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addCookies(session());
    const p = await ctx.newPage();
    await fetch(`${GRAPH}/__control?rich=1&delayMs=2500`);
    PSQL(`update public.ad_accounts set sync_requested_at=now() where id='${ACC}'`);
    await sleep(6000);
    await p.goto(`http://127.0.0.1:${PORT}/configuracoes/integracoes/meta-marketing`);
    await p.getByText("Conta Interrupção").waitFor({ timeout: 20000 });
    await p.getByText("Conta Interrupção").first().scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(ROOT, "artifacts/agendamento/11-meta-sincronizando.png") });
    check("tela mostra o andamento", /Sincronizando/.test(await p.locator("body").innerText()));
    await b.close();
  } finally {
    kill(app); if (second) kill(second);
    await fetch(`${GRAPH}/__control`);
  }
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
