// Apoio comum dos cenários de navegador.
const { execSync } = require("child_process");
const PSQL = (q) => execSync(`psql -h ${process.env.E2E_DIR} -p ${process.env.E2E_PG_PORT} -U postgres -d e2e -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !extra ? "" : ` — ${extra}`}`); };
const finish = () => { if (results.some((r) => !r)) process.exit(1); };
const session = () => {
  const keys = require(process.env.E2E_DIR + "/keys.json");
  const value = { access_token: keys.user, refresh_token: "x", expires_at: 4102444800, expires_in: 3600, token_type: "bearer", user: { id: "00000000-0000-4000-8000-0000000000a1", email: "owner@e2e.test", aud: "authenticated" } };
  return [{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify(value)).toString("base64url"), domain: "127.0.0.1", path: "/" }];
};
module.exports = { PSQL, check, finish, session };
