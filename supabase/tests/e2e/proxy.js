// Proxy local do E2E: (1) remove o prefixo /rest/v1 e encaminha ao PostgREST; (2) stub MÍNIMO de GoTrue
// (/auth/v1/user) que valida o JWT HS256 com o segredo local — só para testar telas logadas em banco descartável.
const http = require("http"), crypto = require("crypto");
const SECRET = process.env.E2E_JWT_SECRET, PGRST = Number(process.env.E2E_PGRST_PORT), PORT = Number(process.env.E2E_PROXY_PORT);
function verify(tok) {
  const [h, p, s] = (tok || "").split(".");
  if (!s || crypto.createHmac("sha256", SECRET).update(h + "." + p).digest("base64url") !== s) return null;
  const c = JSON.parse(Buffer.from(p, "base64url").toString()); return c.exp * 1000 > Date.now() ? c : null;
}
http.createServer((req, res) => {
  if (req.url.startsWith("/auth/v1/user")) {
    const c = verify((req.headers.authorization || "").replace(/^Bearer /, ""));
    if (!c || c.role !== "authenticated") { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"msg":"invalid"}'); }
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ id: c.sub, aud: "authenticated", role: "authenticated", email: c.email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" }));
  }
  const p = http.request({ host: "127.0.0.1", port: PGRST, path: req.url.replace(/^\/rest\/v1/, ""), method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  req.pipe(p); p.on("error", () => { res.statusCode = 502; res.end(); });
}).listen(PORT);
