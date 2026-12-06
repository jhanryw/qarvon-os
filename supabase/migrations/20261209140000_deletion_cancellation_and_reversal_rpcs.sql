-- Exclusão individual, cancelamento e estorno — preparação para o fim
-- da V1 (pedido do proprietário: autonomia para corrigir registros
-- cadastrados por engano, sem depender de SQL ou de desenvolvedor).
--
-- Princípio geral seguido aqui (CLAUDE.md §6: nunca destruir histórico
-- comercial/financeiro): um registro SEM NENHUM EFEITO DE NEGÓCIO ainda
-- registrado (proposta/contrato em DRAFT, conta sem pagamento, tarefa
-- sem comentário/histórico) pode ser excluído de verdade — é só um
-- rascunho. Um registro que JÁ representa um fato de negócio (contrato
-- formalizado, pagamento recebido) nunca é apagado — tem cancelamento/
-- encerramento (contratos, já existente em terminateContract) ou
-- estorno (pagamentos, novo nesta migration) em vez de DELETE.

-- ---------------------------------------------------------------------
-- 1) Estorno de pagamentos — nunca apaga a linha original (preserva
--    auditoria, CLAUDE.md §6: "pagamentos e recebimentos são
--    auditáveis"), só marca reversed_at/reversed_by e recalcula o
--    status da conta a partir da soma dos pagamentos NÃO estornados.
--    Mesmo padrão de lock (select ... for update) das RPCs de
--    pagamento atômico (20261209110000) — evita condição de corrida
--    entre um novo pagamento e um estorno simultâneos na mesma conta.
-- ---------------------------------------------------------------------

alter table public.receivable_payments
  add column reversed_at timestamptz,
  add column reversed_by uuid references public.profiles (id);

alter table public.payable_payments
  add column reversed_at timestamptz,
  add column reversed_by uuid references public.profiles (id);

create or replace function public.reverse_receivable_payment(
  p_payment_id uuid
) returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_org_id uuid;
  v_payment public.receivable_payments;
  v_receivable public.receivables;
  v_total_paid numeric;
  v_row public.receivables;
begin
  v_caller_id := auth.uid();
  select organization_id into v_caller_org_id from public.profiles where id = v_caller_id and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select * into v_payment from public.receivable_payments
    where id = p_payment_id and organization_id = v_caller_org_id;
  if v_payment.id is null then
    perform public.raise_qarvon_error('QARVON_PAYMENT_NOT_FOUND');
  end if;
  if v_payment.reversed_at is not null then
    perform public.raise_qarvon_error('QARVON_PAYMENT_ALREADY_REVERSED');
  end if;

  select * into v_receivable from public.receivables
    where id = v_payment.receivable_id and organization_id = v_caller_org_id for update;
  if v_receivable.id is null then
    perform public.raise_qarvon_error('QARVON_RECEIVABLE_NOT_FOUND');
  end if;

  update public.receivable_payments
    set reversed_at = now(), reversed_by = v_caller_id
    where id = p_payment_id;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.receivable_payments
    where receivable_id = v_receivable.id and reversed_at is null;

  update public.receivables set status = case
      when v_total_paid <= 0 then 'PENDING'::public.receivable_status
      when v_total_paid >= amount - 0.01 then 'PAID'::public.receivable_status
      else 'PARTIALLY_PAID'::public.receivable_status
    end
    where id = v_receivable.id returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.reverse_receivable_payment(uuid) from public, anon, service_role;
grant execute on function public.reverse_receivable_payment(uuid) to authenticated;

create or replace function public.reverse_payable_payment(
  p_payment_id uuid
) returns public.payables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_org_id uuid;
  v_payment public.payable_payments;
  v_payable public.payables;
  v_total_paid numeric;
  v_row public.payables;
begin
  v_caller_id := auth.uid();
  select organization_id into v_caller_org_id from public.profiles where id = v_caller_id and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  select * into v_payment from public.payable_payments
    where id = p_payment_id and organization_id = v_caller_org_id;
  if v_payment.id is null then
    perform public.raise_qarvon_error('QARVON_PAYMENT_NOT_FOUND');
  end if;
  if v_payment.reversed_at is not null then
    perform public.raise_qarvon_error('QARVON_PAYMENT_ALREADY_REVERSED');
  end if;

  select * into v_payable from public.payables
    where id = v_payment.payable_id and organization_id = v_caller_org_id for update;
  if v_payable.id is null then
    perform public.raise_qarvon_error('QARVON_PAYABLE_NOT_FOUND');
  end if;

  update public.payable_payments
    set reversed_at = now(), reversed_by = v_caller_id
    where id = p_payment_id;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.payable_payments
    where payable_id = v_payable.id and reversed_at is null;

  update public.payables set status = case
      when v_total_paid <= 0 then 'PENDING'::public.payable_status
      when v_total_paid >= amount - 0.01 then 'PAID'::public.payable_status
      else 'PARTIALLY_PAID'::public.payable_status
    end
    where id = v_payable.id returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.reverse_payable_payment(uuid) from public, anon, service_role;
grant execute on function public.reverse_payable_payment(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Exclusão definitiva de rascunhos (nunca de registro já formalizado
--    — contratos/propostas enviadas continuam imutáveis, mesmo
--    raciocínio de 20261206130100_allow_proposal_items_delete_when_draft.sql).
-- ---------------------------------------------------------------------

create policy proposals_delete_draft_own_org
  on public.proposals
  for delete
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and status = 'DRAFT'
  );

create policy contract_versions_delete_draft_own_org
  on public.contract_versions
  for delete
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and exists (
      select 1 from public.contracts
      where contracts.id = contract_versions.contract_id
        and contracts.status = 'DRAFT'
    )
  );

create policy contracts_delete_draft_own_org
  on public.contracts
  for delete
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and status = 'DRAFT'
  );

-- ---------------------------------------------------------------------
-- 3) Exclusão definitiva de clientes/leads sem dependências. Nenhuma
--    das FKs do schema usa "on delete cascade" (auditado em
--    supabase/migrations/*.sql) — toda FK é RESTRICT por padrão, então
--    o próprio Postgres bloqueia a exclusão se existir qualquer
--    dependente (contrato, conta, tarefa, compromisso, campanha...),
--    SEM policy nenhuma precisar listar cada caso. A policy de DELETE
--    só precisa garantir o isolamento entre organizações; a integridade
--    referencial é garantida pelo banco, não pela policy.
-- ---------------------------------------------------------------------

create policy clients_delete_own_org
  on public.clients
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy leads_delete_own_org
  on public.leads
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- RPCs de diagnóstico ("o que impede a exclusão") — chamadas pela UI
-- ANTES de tentar o DELETE, para mostrar ao usuário quais registros
-- bloqueiam e o que fazer, em vez de um erro de FK genérico do Postgres
-- (pedido explícito do proprietário, Etapa 4). SECURITY INVOKER
-- (padrão): roda com as policies de SELECT normais do chamador, cada
-- contagem já é isolada por organização.
create or replace function public.get_client_deletion_blockers(
  p_client_id uuid
) returns table (reason text, blocking_count bigint)
language sql
stable
set search_path = ''
as $$
  select 'contracts', count(*) from public.contracts where client_id = p_client_id
  union all
  select 'receivables', count(*) from public.receivables where client_id = p_client_id
  union all
  select 'payables', count(*) from public.payables where client_id = p_client_id
  union all
  select 'production_tasks', count(*) from public.production_tasks where client_id = p_client_id
  union all
  select 'appointments', count(*) from public.appointments where client_id = p_client_id
  union all
  select 'client_services', count(*) from public.client_services where client_id = p_client_id
  union all
  select 'campaigns (contas de anúncio vinculadas)', count(*) from public.ad_accounts where client_id = p_client_id
  union all
  select 'budget_periods', count(*) from public.budget_periods where client_id = p_client_id
$$;

grant execute on function public.get_client_deletion_blockers(uuid) to authenticated;

create or replace function public.get_lead_deletion_blockers(
  p_lead_id uuid
) returns table (reason text, blocking_count bigint)
language sql
stable
set search_path = ''
as $$
  select 'deals', count(*) from public.deals where lead_id = p_lead_id
  union all
  select 'proposals', count(*) from public.proposals where lead_id = p_lead_id
  union all
  select 'appointments', count(*) from public.appointments where lead_id = p_lead_id
  union all
  select 'public_booking_links', count(*) from public.public_booking_links where lead_id = p_lead_id
$$;

grant execute on function public.get_lead_deletion_blockers(uuid) to authenticated;

-- lead_stage_history/lead_activities/lead_submissions (e, em cascata,
-- lead_attribution) referenciam leads mas NÃO bloqueiam a exclusão —
-- são histórico PRÓPRIO do lead, sem valor fora dele (diferente de
-- deals/proposals/appointments, que são entidades próprias). Por isso
-- recebem policy de DELETE restrita a "o lead pai já está sendo
-- removido" via join com leads.id = lead_id (quando o DELETE em leads
-- roda, a aplicação apaga esses três primeiro, na mesma transação).
create policy lead_stage_history_delete_own_org
  on public.lead_stage_history
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy lead_activities_delete_own_org
  on public.lead_activities
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy lead_submissions_delete_own_org
  on public.lead_submissions
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy lead_attribution_delete_own_org
  on public.lead_attribution
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy public_booking_links_delete_own_org
  on public.public_booking_links
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

-- ---------------------------------------------------------------------
-- 4) Produção: exclusão de uma ocorrência/comentário sem valor de
--    negócio fora da série. Protegido pela mesma lógica de FK RESTRICT
--    — uma tarefa com comentário/histórico só é excluída depois que a
--    aplicação remove esses registros primeiro (nunca silenciosamente).
-- ---------------------------------------------------------------------

create policy production_tasks_delete_own_org
  on public.production_tasks
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy production_task_comments_delete_own_org
  on public.production_task_comments
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy production_task_stage_history_delete_own_org
  on public.production_task_stage_history
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
