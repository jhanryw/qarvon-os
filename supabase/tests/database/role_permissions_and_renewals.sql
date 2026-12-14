-- B13 (migrations 20261214100000/100100) e B22 (100200).
-- Executar com: supabase test db
begin;
select plan(25);

insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'Org A'), ('00000000-0000-0000-0000-000000000002', 'Org B');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'sales@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'prod@example.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Admin', 'admin@example.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Sales', 'sales@example.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'Prod', 'prod@example.com', 'PRODUCTION');
insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000001', 'Cliente'),
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-000000000002', 'Outro');
insert into public.financial_accounts (id, organization_id, name, type) values
  ('00000000-0000-0000-0000-00000000ac01', '00000000-0000-0000-0000-000000000001', 'Banco', 'BANK');
insert into public.contracts (id, organization_id, client_id, title, status, billing_type, monthly_value, starts_at, ends_at) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-00000000ca01', 'Antigo', 'ACTIVE', 'RECURRING', 100, '2026-01-01', '2026-06-15');
insert into public.contracts (id, organization_id, client_id, title, status, billing_type, monthly_value, starts_at, renewed_from_contract_id) values
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-00000000ca01', 'Novo', 'ACTIVE', 'RECURRING', 120, '2026-06-15', '00000000-0000-0000-0000-00000000c001');
insert into public.receivables (id, organization_id, client_id, contract_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
   '00000000-0000-0000-0000-00000000c002', 'Mensalidade contratual', '2026-06-01', '2026-06-05', 120);

-- B22
insert into public.receivables (organization_id, client_id, contract_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
   '00000000-0000-0000-0000-00000000c001', 'Mensalidade contratual', '2026-06-01', '2026-06-05', 100);
select is((select count(*)::int from public.receivables where competence_date = '2026-06-01'), 1,
  'contrato anterior não duplica o mês já cobrado pela renovação');
insert into public.receivables (id, organization_id, client_id, contract_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-00000000ee05', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
   '00000000-0000-0000-0000-00000000c001', 'Mensalidade contratual', '2026-05-01', '2026-05-05', 100);
select is((select count(*)::int from public.receivables), 2, 'competência anterior segue normal');
update public.receivables set status = 'CANCELLED' where id = '00000000-0000-0000-0000-00000000ee01';
insert into public.receivables (organization_id, client_id, contract_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
   '00000000-0000-0000-0000-00000000c001', 'Mensalidade contratual', '2026-06-01', '2026-06-05', 100);
select is((select count(*)::int from public.receivables where competence_date = '2026-06-01' and status <> 'CANCELLED'), 1,
  'cobrança cancelada não bloqueia nova');

update public.receivables set status = 'PAID' where competence_date = '2026-05-01';
insert into public.receivables (organization_id, client_id, contract_id, description, competence_date, due_date, amount) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000ca01',
   '00000000-0000-0000-0000-00000000c002', 'Mensalidade contratual', '2026-05-01', '2026-05-05', 120);
select is((select count(*)::int from public.receivables where competence_date = '2026-05-01'), 1,
  'mensalidade já paga não é cobrada de novo pela renovação');
update public.receivables set status = 'PENDING' where competence_date = '2026-05-01';

-- SALES
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
select is((select count(*)::int from public.financial_accounts), 0, 'SALES não lê contas bancárias');
select is((select count(*)::int from public.receivables), 0, 'SALES não lê recebíveis');
select is((select count(*)::int from public.contracts), 0, 'SALES não lê a tabela de contratos');
select is((select count(*)::int from public.list_contract_summaries()), 2, 'SALES lê o resumo comercial');
select is((select count(*)::int from public.clients), 1, 'SALES só vê clientes da própria organização');
select throws_ok($$ insert into public.financial_accounts (organization_id, name, type)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'BANK') $$, '42501', null, 'SALES não cria conta');
select throws_ok($$ select public.register_receivable_payment('00000000-0000-0000-0000-00000000ee05',
  '00000000-0000-0000-0000-00000000ac01', 1, '2026-06-01', null) $$, '42501', null, 'SALES não registra pagamento via RPC');
insert into public.leads (organization_id, name) values ('00000000-0000-0000-0000-000000000001', 'Lead');
select is((select count(*)::int from public.leads), 1, 'SALES segue operando o comercial');
select is(public.has_executive_access(), false, 'SALES sem acesso executivo');
select throws_ok($$ insert into public.executive_access (profile_id, organization_id)
  values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'ninguém se autoconcede pela API');

-- PRODUCTION
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select is((select count(*)::int from public.leads), 0, 'PRODUCTION não lê leads');
select is((select count(*)::int from public.list_contract_summaries()), 0, 'PRODUCTION não lê contratos');
select is((select count(*)::int from public.payables), 0, 'PRODUCTION não lê pagáveis');
select is((select count(*)::int from public.clients), 1, 'PRODUCTION lê clientes');
select throws_ok($$ insert into public.clients (organization_id, trade_name)
  values ('00000000-0000-0000-0000-000000000001', 'X') $$, '42501', null, 'PRODUCTION não cria cliente');
select throws_ok($$ update public.clients set trade_name = 'X' $$, '42501', null, 'PRODUCTION não altera cliente');

-- ADMIN
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.contracts), 2, 'ADMIN lê contratos');
select is((select count(*)::int from public.financial_accounts), 1, 'ADMIN lê contas');
select is(public.has_executive_access(), false, 'ADMIN não ganha acesso executivo pelo papel');
reset role;
insert into public.executive_access (profile_id, organization_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001');
set local role authenticated;
select is(public.has_executive_access(), true, 'concessão explícita habilita');
reset role;
set local role anon;
select throws_ok($$ select * from public.list_contract_summaries() $$, '42501', null, 'anônimo não executa o resumo');

select * from finish();
rollback;
