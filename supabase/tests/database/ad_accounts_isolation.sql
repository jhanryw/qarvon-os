-- Testa que um usuário autenticado só enxerga contas de anúncio e
-- métricas diárias da própria organização, mesmo existindo dados de outra
-- organização no banco. Mesmo padrão de clients_isolation.sql.
--
-- Executar com: supabase test db
-- (depende do Supabase CLI + Docker; não executável no ambiente deste agente)

begin;
select plan(3);

insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'Org A'),
  ('00000000-0000-0000-0000-000000000002', 'Org B');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'user-a@example.com');

insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'User A', 'user-a@example.com', 'ADMIN');

insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'Cliente Org A'),
  ('00000000-0000-0000-0000-00000000cb01', '00000000-0000-0000-0000-000000000002', 'Cliente Org B');

insert into public.ad_accounts (id, organization_id, client_id, meta_account_id, name, currency, timezone, status) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01', 'act_111', 'Conta Org A', 'BRL', 'America/Sao_Paulo', 'ACTIVE'),
  ('00000000-0000-0000-0000-00000000ab01', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000cb01', 'act_222', 'Conta Org B', 'BRL', 'America/Sao_Paulo', 'ACTIVE');

insert into public.ad_metrics_daily (organization_id, ad_account_id, entity_type, entity_id, date, currency, spend) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000aa01', 'AD_ACCOUNT', '00000000-0000-0000-0000-00000000aa01', '2026-12-01', 'BRL', 100),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000ab01', 'AD_ACCOUNT', '00000000-0000-0000-0000-00000000ab01', '2026-12-01', 'BRL', 200);

-- Simula sessão autenticada como User A (Org A).
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select is(
  (select count(*)::int from public.ad_accounts),
  1,
  'usuário A só enxerga contas de anúncio da própria organização'
);

select is(
  (select name from public.ad_accounts limit 1),
  'Conta Org A',
  'conta visível é a da Org A'
);

select is(
  (select count(*)::int from public.ad_metrics_daily),
  1,
  'usuário A só enxerga métricas diárias da própria organização'
);

select * from finish();
rollback;
