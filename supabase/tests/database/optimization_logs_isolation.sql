-- Testa que um usuário autenticado só enxerga registros de otimização da
-- própria organização. Mesmo padrão de clients_isolation.sql.
--
-- Executar com: supabase test db
-- (depende do Supabase CLI + Docker; não executável no ambiente deste agente)

begin;
select plan(2);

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

insert into public.optimization_logs (organization_id, client_id, responsible_profile_id, occurred_at, change_description) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-0000000000a1', '2026-12-01', 'Ajuste de público na campanha X'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000cb01', '00000000-0000-0000-0000-0000000000a1', '2026-12-01', 'Ajuste de público na campanha Y');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select is(
  (select count(*)::int from public.optimization_logs),
  1,
  'usuário A só enxerga registros de otimização da própria organização'
);

select is(
  (select change_description from public.optimization_logs limit 1),
  'Ajuste de público na campanha X',
  'registro visível é o da Org A'
);

select * from finish();
rollback;
