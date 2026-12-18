begin;
select plan(15);
insert into public.organizations (id, name) values ('00000000-0000-0000-0000-000000000001', 'A'), ('00000000-0000-0000-0000-000000000002', 'B');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.com'), ('00000000-0000-0000-0000-0000000000b1', 'b@x.com');
insert into public.profiles (id, organization_id, name, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'A', 'a@x.com', 'ADMIN'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'B', 'b@x.com', 'ADMIN');
insert into public.clients (id, organization_id, trade_name) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'C');
insert into public.service_types (id, organization_id, name) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'Tráfego');
insert into public.client_services (id, organization_id, client_id, service_type_id, billing_type, amount, starts_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'RECURRING', 2000, '2026-10-01');
insert into public.contracts (id, organization_id, client_id, title, billing_type, status, starts_at, ends_at) values
  ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'K', 'RECURRING', 'DRAFT', '2026-10-01', '2027-03-31');
insert into public.contract_services (organization_id, contract_id, client_service_id) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000e1');
update public.contracts set monthly_value = 2000 where id = '00000000-0000-0000-0000-0000000000b9';
update public.contracts set status = 'ACTIVE' where id = '00000000-0000-0000-0000-0000000000b9';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select throws_ok($$ select public.register_contract_amendment('00000000-0000-0000-0000-0000000000b9','TERM_EXTENSION','2027-04-01','x',null,null,'2027-09-30') $$, 'QARVON_NOT_FOUND', 'outra organização não registra aditivo');
select is((select count(*)::int from public.contract_amendments), 0, 'outra organização não lê aditivos');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is((select number from public.register_contract_amendment('00000000-0000-0000-0000-0000000000b9','AMOUNT_CHANGE','2027-02-01','reajuste','00000000-0000-0000-0000-0000000000e1',2500)), 1, 'aditivo 1 numerado');
select is((select amount::text from public.client_services where id = '00000000-0000-0000-0000-0000000000e1'), '2000.00', 'valor antigo preservado');
select is((select ends_at::text from public.client_services where id = '00000000-0000-0000-0000-0000000000e1'), '2027-01-31', 'vigência antiga encerrada no dia anterior');
select is((select count(*)::int from public.client_services where amount = 2500 and starts_at = '2027-02-01'), 1, 'nova linha de vigência criada');
select is((select count(*)::int from public.contract_services where contract_id = '00000000-0000-0000-0000-0000000000b9'), 2, 'nova linha vinculada ao contrato');
select is((select number from public.register_contract_amendment('00000000-0000-0000-0000-0000000000b9','TERM_EXTENSION','2027-04-01','prorroga',null,null,'2027-09-30')), 2, 'aditivo 2 numerado');
select throws_ok($$ insert into public.contract_amendments (organization_id, contract_id, number, kind, effective_on, description) values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b9',9,'SERVICE_END','2027-01-01','manual') $$, '42501', 'escrita direta em aditivos é bloqueada');
select is((select monthly_value::text from public.contracts where id = '00000000-0000-0000-0000-0000000000b9'), '2000.00', 'aditivo futuro não altera o valor mensal antes da vigência');
select is(public.apply_due_contract_amendments(), 0, 'nada vence ainda');
reset role;
update public.contract_amendments set effective_on = current_date - 1 where number = 1;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select is(public.apply_due_contract_amendments(), 1, 'aplica o aditivo vencido uma vez');
reset role;
set local role service_role;
select is((select coalesce(sum(applied),0)::int from public.apply_due_contract_amendments_all()), 0, 'job: nada vencido (aditivo 2 é futuro)');
reset role;
update public.contract_amendments set effective_on = current_date - 1 where number = 2;
set local role service_role;
select is((select coalesce(sum(applied),0)::int from public.apply_due_contract_amendments_all()), 1, 'job: aplica o vencido');
select is((select coalesce(sum(applied),0)::int from public.apply_due_contract_amendments_all()), 0, 'job: idempotente na segunda execução');
select * from finish();
rollback;
