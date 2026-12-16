begin;
select plan(8);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000a4', 'p@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000001', 'P', 'p@x.com', 'PRODUCTION'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
set local session_replication_role = replica;
insert into public.ad_accounts (id, organization_id, meta_account_id, name, currency, timezone, status) values
  ('60000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', 'act_1', 'C', 'BRL', 'America/Sao_Paulo', 'ACTIVE');
insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend) values
  ('00000000-0000-0000-0000-000000000001', '60000000-0000-4000-8000-000000000001', 'AD_ACCOUNT', '60000000-0000-4000-8000-000000000001', (now() at time zone 'America/Sao_Paulo')::date, 'BRL', 42);
set local session_replication_role = origin;
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select lives_ok($$ insert into public.ad_budget_entries (organization_id, ad_account_id, kind, amount, day_spend_at_entry) values ('00000000-0000-0000-0000-000000000001', '60000000-0000-4000-8000-000000000001', 'BALANCE', 500, 9999) $$, 'SALES registra saldo');
select is((select day_spend_at_entry from public.ad_budget_entries), 42.00, 'gasto do dia vem do banco, não do cliente');
select throws_ok($$ insert into public.ad_budget_entries (organization_id, ad_account_id, kind, amount) values ('00000000-0000-0000-0000-000000000001', '60000000-0000-4000-8000-000000000001', 'RECHARGE', -1) $$, '23514', null, 'recarga negativa recusada');
select throws_ok($$ update public.ad_budget_entries set amount = 1 $$, '42501', null, 'histórico é imutável');
select throws_ok($$ insert into public.ad_budget_events (organization_id, ad_account_id, kind, dedupe_key, message) values ('00000000-0000-0000-0000-000000000001', '60000000-0000-4000-8000-000000000001', 'LOW_1D', 'k', 'm') $$, '42501', null, 'usuário não grava evento');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select is((select count(*)::int from public.ad_budget_entries), 0, 'PRODUCTION não vê');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from public.ad_budget_entries), 0, 'outra organização não vê');
select throws_ok($$ insert into public.ad_budget_entries (organization_id, ad_account_id, kind, amount) values ('00000000-0000-0000-0000-000000000002', '60000000-0000-4000-8000-000000000001', 'BALANCE', 1) $$, 'P0001', 'QARVON_INVALID_INPUT', 'conta de outra organização recusada');
select * from finish();
rollback;
