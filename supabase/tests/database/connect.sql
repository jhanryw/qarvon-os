-- Isolamento, privilégios, FKs compostas, filas e ordem de status do Qarvon Connect. Tudo em transação revertida.
begin;
insert into public.organizations (id, name) values ('a0000000-0000-4000-8000-000000000001','Org A'), ('b0000000-0000-4000-8000-000000000001','Org B');
insert into auth.users (id, email) values ('a0000000-0000-4000-8000-0000000000a1','a@x'), ('a0000000-0000-4000-8000-0000000000a2','s@x'),
  ('a0000000-0000-4000-8000-0000000000a3','p@x'), ('b0000000-0000-4000-8000-0000000000b1','b@x');
insert into public.profiles (id, organization_id, name, email, role) values
  ('a0000000-0000-4000-8000-0000000000a1','a0000000-0000-4000-8000-000000000001','Admin A','a@x','ADMIN'),
  ('a0000000-0000-4000-8000-0000000000a2','a0000000-0000-4000-8000-000000000001','Sales A','s@x','SALES'),
  ('a0000000-0000-4000-8000-0000000000a3','a0000000-0000-4000-8000-000000000001','Prod A','p@x','PRODUCTION'),
  ('b0000000-0000-4000-8000-0000000000b1','b0000000-0000-4000-8000-000000000001','Admin B','b@x','ADMIN');
insert into public.connect_companies (id, organization_id, name) values
  ('c1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','Empresa 1'),
  ('c2000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','Empresa 2');
insert into public.connect_connections (id, organization_id, company_id, waba_id, status) values ('d1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','111','CONNECTED');
insert into public.connect_connection_secrets (connection_id, company_id, token_encrypted) values ('d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','v1:x');
insert into public.connect_numbers (id, organization_id, company_id, connection_id, phone_number_id) values ('e1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','222');
insert into public.connect_contacts (id, organization_id, company_id, phone) values ('f1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','5584999990000');
insert into public.connect_contacts (id, organization_id, company_id, phone) values ('f2000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000001','5584999990000');

select public.ok(true, 'mesmo telefone em empresas diferentes é permitido');
select public.throws_ok($q$insert into public.connect_messages (organization_id, company_id, number_id, contact_id, direction, origin, status)
  values ('a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000001','OUT','API','QUEUED')$q$, '23503', 'mensagem não referencia contato de outra empresa');
select public.throws_ok($q$insert into public.connect_connections (organization_id, company_id, waba_id) values ('a0000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000001','111')$q$, '23505', 'WABA ativa não entra em duas empresas');

-- Fila: trava de envio, reserva única e status monotônico
insert into public.connect_messages (id, organization_id, company_id, number_id, contact_id, direction, origin, status, dedupe_key)
  values ('aa000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','OUT','API','QUEUED','k1');
select public.throws_ok($q$insert into public.connect_messages (organization_id, company_id, number_id, direction, origin, status, dedupe_key)
  values ('a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','OUT','API','QUEUED','k1')$q$, '23505', 'dedupe_key impede envio duplicado');
select public.is((select count(*)::int from public.connect_claim_messages(10)), 0, 'empresa sem envio habilitado não entrega nada da fila');
update public.connect_companies set sending_enabled = true, emergency_stop = true where id = 'c1000000-0000-4000-8000-000000000001';
select public.is((select count(*)::int from public.connect_claim_messages(10)), 0, 'parada de emergência bloqueia a fila');
update public.connect_companies set emergency_stop = false where id = 'c1000000-0000-4000-8000-000000000001';
select public.is((select count(*)::int from public.connect_claim_messages(10)), 1, 'reserva a mensagem');
select public.is((select count(*)::int from public.connect_claim_messages(10)), 0, 'não reserva duas vezes');
update public.connect_messages set locked_at = now() - interval '10 minutes' where id = 'aa000000-0000-4000-8000-000000000001';
select public.is((select count(*)::int from public.connect_claim_messages(10)), 0, 'envio interrompido não é reenviado');
select public.is((select status from public.connect_messages where id = 'aa000000-0000-4000-8000-000000000001'), 'UNKNOWN', 'e fica como incerto');
update public.connect_messages set wamid = 'wamid.1' where id = 'aa000000-0000-4000-8000-000000000001';
select public.connect_apply_status('c1000000-0000-4000-8000-000000000001','wamid.1','READ', now(), null, null, null);
select public.connect_apply_status('c1000000-0000-4000-8000-000000000001','wamid.1','SENT', now(), null, null, null);
select public.is((select status from public.connect_messages where wamid = 'wamid.1'), 'READ', 'status atrasado não regride');
select public.is(public.connect_apply_status('c2000000-0000-4000-8000-000000000001','wamid.1','FAILED', now(), 1, 'x', null), false, 'outra empresa não altera a mensagem');

-- RLS
set local role authenticated;
set local request.jwt.claim.sub = 'a0000000-0000-4000-8000-0000000000a1';
select public.is((select count(*)::int from public.connect_companies), 2, 'ADMIN vê as empresas da própria organização');
select public.is((select count(*)::int from public.connect_connections), 1, 'ADMIN vê conexões');
select public.throws_ok('select * from public.connect_connection_secrets', '42501', 'ninguém autenticado lê segredos');
select public.throws_ok('select * from public.connect_api_keys', '42501', 'nem hashes de chaves de API');
select public.throws_ok($q$update public.connect_companies set sending_enabled = true$q$, '42501', 'sem escrita direta pelo cliente');
select public.throws_ok('select * from public.connect_claim_messages(1)', '42501', 'fila não é executável pelo cliente');
set local request.jwt.claim.sub = 'a0000000-0000-4000-8000-0000000000a2';
select public.is((select count(*)::int from public.connect_contacts), 2, 'SALES vê contatos');
select public.is((select count(*)::int from public.connect_connections), 0, 'SALES não vê conexões');
set local request.jwt.claim.sub = 'a0000000-0000-4000-8000-0000000000a3';
select public.is((select count(*)::int from public.connect_contacts), 0, 'PRODUCTION não vê contatos');
set local request.jwt.claim.sub = 'b0000000-0000-4000-8000-0000000000b1';
select public.is((select count(*)::int from public.connect_companies), 0, 'outra organização não vê nada');
select public.is((select count(*)::int from public.connect_messages), 0, 'nem mensagens');
reset role;

-- O Connect nunca impede excluir cliente ou usuário
insert into public.clients (id, organization_id, trade_name) values ('cc000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','Cliente X');
update public.connect_companies set client_id = 'cc000000-0000-4000-8000-000000000001' where id = 'c2000000-0000-4000-8000-000000000001';
select public.lives_ok($q$delete from public.clients where id = 'cc000000-0000-4000-8000-000000000001'$q$, 'cliente vinculado ao Connect pode ser excluído');
select public.is((select client_id::text from public.connect_companies where id = 'c2000000-0000-4000-8000-000000000001'), null, 'a empresa permanece, sem o vínculo');
insert into public.connect_conversations (id, organization_id, company_id, number_id, contact_id, assigned_to) values ('bb000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a2');
insert into public.connect_notes (organization_id, company_id, conversation_id, author_id, body) values ('a0000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000a2','nota');
select public.lives_ok($q$delete from public.profiles where id = 'a0000000-0000-4000-8000-0000000000a2'$q$, 'usuário com conversa e nota pode ser excluído');
select public.is((select count(*)::int from public.connect_notes where author_id is null), 1, 'a nota permanece');

-- Padrões seguros
select public.is((select count(*)::int from pg_tables where schemaname = 'public' and tablename like 'connect\_%' and not rowsecurity), 0, 'toda tabela connect_* tem RLS');
select public.is((select (sending_enabled or not test_mode)::text from public.connect_companies where id = 'c2000000-0000-4000-8000-000000000001'), 'false', 'empresa nasce sem envio e em modo de teste');
rollback;
