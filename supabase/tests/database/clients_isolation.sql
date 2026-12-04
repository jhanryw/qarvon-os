-- Testa que um usuário autenticado só enxerga clientes/serviços da própria
-- organização, mesmo existindo dados de outra organização no banco.
-- Mesmo padrão de rls_isolation.sql.
--
-- Executar com: supabase test db
-- (depende do Supabase CLI + Docker; não executável no ambiente deste agente)

begin;
select plan(4);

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

insert into public.service_types (id, organization_id, name) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-000000000001', 'Gestão de tráfego pago'),
  ('00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-000000000002', 'Gestão de tráfego pago');

insert into public.client_services (organization_id, client_id, service_type_id, billing_type, amount) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-00000000fa01', 'RECURRING', 1500),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000cb01', '00000000-0000-0000-0000-00000000fb01', 'RECURRING', 2000);

-- Simula sessão autenticada como User A (Org A).
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';

select is(
  (select count(*)::int from public.clients),
  1,
  'usuário A só enxerga clientes da própria organização'
);

select is(
  (select trade_name from public.clients limit 1),
  'Cliente Org A',
  'cliente visível é o da Org A'
);

select is(
  (select count(*)::int from public.service_types),
  1,
  'usuário A só enxerga tipos de serviço da própria organização'
);

select is(
  (select count(*)::int from public.client_services),
  1,
  'usuário A só enxerga serviços contratados da própria organização'
);

select * from finish();
rollback;
