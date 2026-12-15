begin;
select plan(12);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000a3', 's@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'S', 's@x.com', 'SALES'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.clients (id, organization_id, trade_name) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'Ativo'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000001', 'Indevido'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-000000000001', 'Com histórico');
insert into public.financial_categories (id, organization_id, name, kind, dre_group) values
  ('00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-000000000001', 'Rec', 'REVENUE', 'GROSS_REVENUE');
insert into public.receivables (organization_id, client_id, category_id, description, competence_date, due_date, amount)
  values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-00000000cc01', 'x', '2026-01-01', '2026-01-05', 10);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select throws_ok($$ select public.set_client_lifecycle('00000000-0000-0000-0000-0000000000c1', 'ARCHIVE', 'arquivar ativo') $$, 'QARVON_CLIENT_ACTIVE', 'ativo não arquiva direto');
select public.set_client_lifecycle('00000000-0000-0000-0000-0000000000c1', 'CLOSE', 'cancelou contrato', '2026-12-01');
select is((select status::text from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), 'CHURNED', 'encerrado vira churn');
select is((select relationship_ended_at::text from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), '2026-12-01', 'data de encerramento');
select public.set_client_lifecycle('00000000-0000-0000-0000-0000000000c1', 'ARCHIVE', 'organizar');
select is((select archived_at is not null from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), true, 'arquivado');
select is((select status::text from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), 'CHURNED', 'arquivar preserva churn');
select public.set_client_lifecycle('00000000-0000-0000-0000-0000000000c1', 'RESTORE', 'voltou a listar');
select is((select archived_at is null from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), true, 'restaurado');
select public.set_client_lifecycle('00000000-0000-0000-0000-0000000000c1', 'REOPEN', 'retomou');
select is((select relationship_ended_at is null from public.clients where id = '00000000-0000-0000-0000-0000000000c1'), true, 'reabertura limpa encerramento');

select is((select count(*)::int from public.client_deletion_impact('00000000-0000-0000-0000-0000000000c3') where blocks), 1, 'impacto lista dependência financeira');
select throws_ok($$ select public.delete_client_permanently('00000000-0000-0000-0000-0000000000c3', 'tentativa') $$, 'QARVON_HAS_DEPENDENCIES', 'com financeiro não exclui');
select public.delete_client_permanently('00000000-0000-0000-0000-0000000000c2', 'cadastro indevido');
select is((select count(*)::int from public.clients where id = '00000000-0000-0000-0000-0000000000c2'), 0, 'cadastro indevido excluído');
select is((select count(*)::int from public.client_lifecycle_events where action = 'DELETED'), 1, 'exclusão auditada');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ select public.delete_client_permanently('00000000-0000-0000-0000-0000000000c1', 'sales') $$, '42501', 'SALES não exclui');
select * from finish();
rollback;
