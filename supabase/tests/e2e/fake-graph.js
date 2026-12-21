// Graph API da Meta SIMULADA (só testes): 1 conta, insights diários no nível da conta (gasto 10, 100 impressões, 5 cliques, 2 leads), sem campanhas.
const http = require("http");
const port = Number(process.argv[2]);
const days = (since, until) => { const o = []; for (let d = new Date(`${since}T12:00:00Z`); d <= new Date(`${until}T12:00:00Z`); d = new Date(d.getTime() + 864e5)) o.push(d.toISOString().slice(0, 10)); return o; };
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const send = (o, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (/\/\d+\/events$/.test(u.pathname)) { let b = ""; req.on("data", (c) => (b += c)); return req.on("end", () => { const names = (JSON.parse(b || "{}").data || []).map((e) => e.event_name).join(","); console.log(`CAPI ${u.pathname.split("/")[2]} ${names}`); send({ events_received: 1 }); }); }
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
