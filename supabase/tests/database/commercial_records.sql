begin;
select plan(8);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','a@x.com'),('00000000-0000-0000-0000-0000000000a3','s@x.com'),('00000000-0000-0000-0000-0000000000b1','b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','A','a@x.com','ADMIN'),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000001','S','s@x.com','SALES'),
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-000000000002','B','b@x.com','ADMIN');
insert into public.leads (id, organization_id, name) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000001','L1');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select lives_ok($$ select public.save_commercial_record('00000000-0000-0000-0000-0000000000f1','DEAL','{"a":1}','t') $$, 'ADMIN grava deal');
select lives_ok($$ select public.save_commercial_record('00000000-0000-0000-0000-0000000000f1','DEAL','{"a":2}','t') $$, 'nova versão');
select is((select max(version) from public.commercial_records), 2, 'versões numeradas');
select throws_ok($$ update public.commercial_records set data = '{}' $$, '42501', 'registro é imutável');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.commercial_records), 0, 'SALES não lê deal');
select throws_ok($$ select public.save_commercial_record('00000000-0000-0000-0000-0000000000f1','DEAL','{}','t') $$, 'QARVON_FORBIDDEN', 'SALES não grava deal');
select lives_ok($$ select public.save_commercial_record('00000000-0000-0000-0000-0000000000f1','DIAGNOSIS','{}','t') $$, 'SALES grava diagnóstico');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.commercial_records), 0, 'outra organização não lê');
select * from finish();
rollback;
