begin;
select plan(7);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','a@x.com'),('00000000-0000-0000-0000-0000000000a3','s@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','A','a@x.com','ADMIN'),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000001','S','s@x.com','SALES');
insert into public.leads (id, organization_id, name) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000001','L1'),('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-000000000001','L2');
insert into public.lead_activities (organization_id, lead_id, type, note) select organization_id, id, 'NOTE', 'x' from public.leads where id = '00000000-0000-0000-0000-0000000000f1';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_ok($$ delete from public.lead_activities $$, '42501', 'SALES não apaga histórico direto');
select throws_ok($$ delete from public.leads where id = '00000000-0000-0000-0000-0000000000f2' $$, '42501', 'SALES não apaga lead direto');
select throws_ok($$ select public.delete_lead_permanently('00000000-0000-0000-0000-0000000000f2','teste') $$, '42501', 'SALES não usa a exclusão autorizada');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select throws_ok($$ delete from public.lead_stage_history $$, '42501', 'ADMIN também não apaga histórico direto');
select throws_ok($$ select public.delete_lead_permanently('00000000-0000-0000-0000-0000000000f2','') $$, 'QARVON_REASON_REQUIRED', 'motivo obrigatório');
select lives_ok($$ select public.delete_lead_permanently('00000000-0000-0000-0000-0000000000f1','cadastro duplicado') $$, 'ADMIN exclui lead sem dependências (com histórico próprio)');
select is((select (purged->>'activities')::int from public.lead_deletion_audit limit 1), 1, 'auditoria registra o que foi removido');
select * from finish();
rollback;
