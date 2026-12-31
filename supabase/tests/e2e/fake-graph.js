// Graph API da Meta SIMULADA (só testes): 1 conta, insights diários no nível da conta (gasto 10, 100 impressões, 5 cliques, 2 leads), sem campanhas.
const http = require("http");
const port = Number(process.argv[2]);
const days = (since, until) => { const o = []; for (let d = new Date(`${since}T12:00:00Z`); d <= new Date(`${until}T12:00:00Z`); d = new Date(d.getTime() + 864e5)) o.push(d.toISOString().slice(0, 10)); return o; };
// modo "rich" (só o teste de interrupção liga): campanhas/conjuntos/anúncios paginados, insights por nível e atraso.
let control = { rich: false, delayMs: 0 };
const log = [];
function richRoute(u) {
  const after = u.searchParams.get("after"), page = after ? Number(after) : 1;
  const paged = (data, pages) => ({ data, paging: page < pages ? { cursors: { after: String(page + 1) }, next: "x" } : { cursors: {} } });
  if (/\/campaigns$/.test(u.pathname)) return paged([{ id: `crash-c${page}`, name: `Campanha ${page}`, effective_status: "ACTIVE" }], 3);
  if (/\/adsets$/.test(u.pathname)) return paged([{ id: "crash-s1", campaign_id: "crash-c1", name: "Conjunto", effective_status: "ACTIVE" }], 1);
  if (/\/ads$/.test(u.pathname)) return paged([{ id: "crash-a1", adset_id: "crash-s1", name: "Anúncio", effective_status: "ACTIVE" }], 1);
  const level = u.searchParams.get("level"), r = JSON.parse(u.searchParams.get("time_range"));
  const ids = { campaign: { campaign_id: "crash-c1" }, adset: { adset_id: "crash-s1" }, ad: { ad_id: "crash-a1" }, account: {} }[level];
  return { data: days(r.since, r.until).map((d) => ({ date_start: d, date_stop: d, account_currency: "BRL", spend: "10.00", impressions: "100", clicks: "5", ...ids })) };
}
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const send = (o, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (u.pathname === "/__control") { control = { rich: u.searchParams.get("rich") === "1", delayMs: Number(u.searchParams.get("delayMs") || 0) }; log.length = 0; return send({ ok: true }); }
  if (u.pathname === "/__log") return send(log);
  if (control.rich && /\/(campaigns|adsets|ads|insights)$/.test(u.pathname)) {
    const range = u.searchParams.get("time_range");
    log.push(`${u.pathname.split("/").pop()}:${u.searchParams.get("level") || ""}:${range ? JSON.parse(range).since : u.searchParams.get("after") || 1}`);
    return setTimeout(() => send(richRoute(u)), control.delayMs);
  }
  if (/\/\d+\/events$/.test(u.pathname)) { let b = ""; req.on("data", (c) => (b += c)); return req.on("end", () => { const names = (JSON.parse(b || "{}").data || []).map((e) => e.event_name).join(","); console.log(`CAPI ${u.pathname.split("/")[2]} ${names}`); send({ events_received: 1 }); }); }
  // WhatsApp (Qarvon Connect): autentica por Bearer.
  if (/\/\d+\/messages$/.test(u.pathname) && req.method === "POST" && /^Bearer /.test(req.headers.authorization || "")) { log.push("whatsapp:message"); req.resume(); return req.on("end", () => send({ messages: [{ id: `wamid.e2e.${log.length}` }] })); }
  if (!u.searchParams.get("access_token")) return send({ error: { message: "sem token", code: 190 } }, 401);
  if (/\/me\/adaccounts$/.test(u.pathname)) return send({ data: [{ id: "act_555", account_id: "555", name: "Conta Meta E2E", currency: "BRL", timezone_name: "America/Sao_Paulo", account_status: 1 }] });
  if (/\/insights$/.test(u.pathname)) {
    if (u.searchParams.get("level") !== "account") return send({ data: [] });
    const r = JSON.parse(u.searchParams.get("time_range"));
    return send({ data: days(r.since, r.until).map((d) => ({ date_start: d, date_stop: d, account_currency: "BRL", spend: "10.00", impressions: "100", clicks: "5", actions: [{ action_type: "lead", value: "2" }] })) });
  }
  if (/\/(campaigns|adsets|ads)$/.test(u.pathname)) return send({ data: [] });
  if (/\/act_\d+$/.test(u.pathname)) return send({ amount_spent: "0", spend_cap: "0", balance: "0", currency: "BRL", account_status: 1 });
  send({ error: { message: "rota não simulada " + u.pathname } }, 404);
}).listen(port, "127.0.0.1");
