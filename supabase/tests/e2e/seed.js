// Gera o SQL de semeadura (stdout) e as chaves JWT locais (keys.json em argv[2]).
const c = require("crypto"), fs = require("fs");
const W = process.argv[2], secret = process.env.E2E_JWT_SECRET;
const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const mk = (claims) => { const h = b({ alg: "HS256", typ: "JWT" }) + "." + b({ iss: "e2e", exp: 4102444800, ...claims }); return h + "." + c.createHmac("sha256", secret).update(h).digest("base64url"); };
fs.writeFileSync(W + "/keys.json", JSON.stringify({ service: mk({ role: "service_role" }), anon: mk({ role: "anon" }),
  user: mk({ role: "authenticated", aud: "authenticated", sub: "00000000-0000-4000-8000-0000000000a1", email: "owner@e2e.test" }) }));
const cfg = { id: "e2e-form", slug: "e2e-form", niche: "E2E", version: "draft",
  theme: { primaryColor: "#0a7", primaryColorHover: "#085", onPrimaryColor: "#fff" },
  cover: { headline: "E2E", subtitle: "s", bullets: ["a"], qualificationFooter: "f", buttonText: "Começar" },
  questions: [
    { id: "name", type: "text", question: "Seu nome?", minLength: 2, maxLength: 80 },
    { id: "whatsapp", type: "phone", question: "Seu WhatsApp?", defaultCountry: "BR" },
    { id: "verba", type: "choice", question: "Verba mensal?", options: [{ label: "Acima de 3 mil", value: "alta" }, { label: "Abaixo de 1 mil", value: "baixa", disqualifies: true, disqualificationReason: "sem_verba" }] }],
  disqualifiedScreen: { title: "Obrigado", body: "Não é o momento." }, qualifiedScreen: { title: "Perfeito", body: "Agende", buttonText: "Agendar" },
  scheduling: { mode: "native", bookingType: "diagnostico" } };
const days = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["09:00", "17:00"]]]));
const O = "00000000-0000-0000-0000-000000000001", U = "00000000-0000-4000-8000-0000000000a1";
console.log(`
insert into public.organizations (id, name) values ('${O}','Qarvon E2E');
insert into auth.users (id,email) values ('${U}','owner@e2e.test'), ('00000000-0000-4000-8000-0000000000f1','x@e2e.test');
insert into public.profiles (id, organization_id, name, email, role) values ('${U}','${O}','Dono','owner@e2e.test','ADMIN');
insert into public.pipelines (id, organization_id, name, is_default, active) values ('10000000-0000-4000-8000-000000000001','${O}','P',true,true);
insert into public.pipeline_stages (id, organization_id, pipeline_id, name, position, probability, stage_type, active) values ('20000000-0000-4000-8000-000000000001','${O}','10000000-0000-4000-8000-000000000001','Novo',1,5,'OPEN',true);
set request.jwt.claim.sub = '${U}'; set role authenticated;
create temp table f as select public.create_public_form('e2e-form','E2E','${JSON.stringify(cfg).replace(/'/g, "''")}'::jsonb) id;
grant all on f to public;
select public.publish_form_draft((select id from f),(select content_hash from public.public_form_versions where form_id=(select id from f) and status='DRAFT'));
reset role;
insert into public.booking_types (organization_id, slug, name, owner_profile_id, duration_minutes, weekly_hours, min_notice_hours, max_days_ahead, timezone, modality, create_meet, active)
 values ('${O}','diagnostico','Diagnóstico','${U}',30,'${JSON.stringify(days)}',0,14,'America/Fortaleza','ONLINE',false,true);`);
