-- A1: correção auditada de lançamentos. Reutiliza receivables/payables e as RPCs
-- de pagamento/estorno; nada é sobrescrito sem trilha (quem, quando, por quê).
-- SECURITY INVOKER: RLS e papel ADMIN valem como numa escrita direta.
create table public.financial_entry_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  entry_type text not null check (entry_type in ('REVENUE','EXPENSE')),
  entry_id uuid not null, -- sem FK: o registro auditado pode ter sido excluído
  action text not null check (action in ('UPDATED','PAYMENT_CORRECTED','PAYMENT_REVERSED','CANCELLED','DELETED')),
  changes jsonb not null default '{}',
  reason text not null check (length(trim(reason)) >= 3),
  actor_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index financial_entry_audit_entry_idx on public.financial_entry_audit (organization_id, entry_id, created_at);
alter table public.financial_entry_audit enable row level security;
revoke all on public.financial_entry_audit from anon, authenticated;
grant select, insert on public.financial_entry_audit to authenticated; -- sem update/delete: trilha imutável
create policy financial_entry_audit_admin on public.financial_entry_audit for all to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN')
  with check (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

create or replace function public.finance_entry_admin()
returns uuid language plpgsql stable security invoker set search_path = public
as $$
declare v_org uuid := public.current_profile_organization_id();
begin
  if v_org is null or public.current_profile_role() <> 'ADMIN' then
    raise exception 'QARVON_FORBIDDEN' using errcode = '42501';
  end if;
  return v_org;
end $$;

-- Edição de campos do título. Título gerado por contrato/recorrência mantém
-- valor, competência e cliente (chave de idempotência).
create or replace function public.update_financial_entry(p_type text, p_id uuid, p_changes jsonb, p_reason text)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.finance_entry_admin();
  v_table text := case p_type when 'REVENUE' then 'receivables' when 'EXPENSE' then 'payables' end;
  v_cp text := case p_type when 'REVENUE' then 'counterparty' else 'supplier_name' end;
  v_pay text := case p_type when 'REVENUE' then 'receivable_payments' else 'payable_payments' end;
  v_fk text := case p_type when 'REVENUE' then 'receivable_id' else 'payable_id' end;
  v_before jsonb; v_after jsonb; v_diff jsonb := '{}'; v_key text; v_paid numeric;
  v_keys text[] := array['description','category_id','client_id','counterparty','cost_center_id','payment_method',
    'notes','amount','competence_date','due_date','scheduled_for'];
begin
  if v_table is null or p_reason is null or length(trim(p_reason)) < 3 then raise exception 'QARVON_INVALID_INPUT'; end if;
  execute format('select to_jsonb(t) from public.%I t where id = $1 and organization_id = $2 for update', v_table)
    into v_before using p_id, v_org;
  if v_before is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_before->>'status' = 'CANCELLED' then raise exception 'QARVON_ENTRY_CANCELLED'; end if;
  v_before := v_before || jsonb_build_object('counterparty', v_before->v_cp);
  v_after := v_before;
  foreach v_key in array v_keys loop
    if p_changes ? v_key and (p_changes->v_key) is distinct from (v_before->v_key) then
      if p_type = 'REVENUE' and v_key = 'cost_center_id' then continue; end if;
      v_after := v_after || jsonb_build_object(v_key, p_changes->v_key);
      v_diff := v_diff || jsonb_build_object(v_key, jsonb_build_object('from', v_before->v_key, 'to', p_changes->v_key));
    end if;
  end loop;
  if v_diff = '{}' then return; end if;
  if (v_before->>'contract_id' is not null or v_before->>'recurring_template_id' is not null
      or v_before->>'recurring_expense_template_id' is not null)
     and (v_diff ?| array['amount','competence_date','client_id']) then
    raise exception 'QARVON_GENERATED_LOCKED';
  end if;

  if p_type = 'REVENUE' then
    update public.receivables set description = v_after->>'description', category_id = (v_after->>'category_id')::uuid,
      client_id = (v_after->>'client_id')::uuid, counterparty = v_after->>'counterparty',
      payment_method = v_after->>'payment_method', notes = v_after->>'notes', amount = (v_after->>'amount')::numeric,
      competence_date = (v_after->>'competence_date')::date, due_date = (v_after->>'due_date')::date,
      scheduled_for = (v_after->>'scheduled_for')::date
    where id = p_id and organization_id = v_org;
  else
    update public.payables set description = v_after->>'description', category_id = (v_after->>'category_id')::uuid,
      client_id = (v_after->>'client_id')::uuid, supplier_name = v_after->>'counterparty',
      cost_center_id = (v_after->>'cost_center_id')::uuid, payment_method = v_after->>'payment_method',
      notes = v_after->>'notes', amount = (v_after->>'amount')::numeric,
      competence_date = (v_after->>'competence_date')::date, due_date = (v_after->>'due_date')::date,
      scheduled_for = (v_after->>'scheduled_for')::date
    where id = p_id and organization_id = v_org;
  end if;

  -- status acompanha o novo valor (o guard impede valor abaixo do já pago)
  if v_diff ? 'amount' then
    execute format('select coalesce(sum(amount), 0) from public.%I where %I = $1 and reversed_at is null', v_pay, v_fk)
      into v_paid using p_id;
    execute format('update public.%I set status = case when $1 <= 0 then ''PENDING'' when $1 >= amount - 0.01
      then ''PAID'' else ''PARTIALLY_PAID'' end::public.%I where id = $2', v_table,
      case p_type when 'REVENUE' then 'receivable_status' else 'payable_status' end) using v_paid, p_id;
  end if;
  insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
    values (v_org, p_type, p_id, 'UPDATED', v_diff, p_reason);
end $$;

-- Corrige conta/data de um pagamento: estorna o original e registra outro
-- com o mesmo valor, na mesma transação. O original permanece como estornado.
create or replace function public.correct_entry_payment(
  p_type text, p_payment_id uuid, p_account_id uuid, p_paid_at date, p_reason text)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_org uuid := public.finance_entry_admin();
  v_old record; v_entry uuid;
begin
  if p_type not in ('REVENUE','EXPENSE') or p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  if not exists (select 1 from public.financial_accounts where id = p_account_id and organization_id = v_org and active) then
    raise exception 'QARVON_ACCOUNT_INACTIVE';
  end if;
  if p_type = 'REVENUE' then
    select receivable_id as entry_id, financial_account_id, amount, paid_at, note, reversed_at into v_old
      from public.receivable_payments where id = p_payment_id and organization_id = v_org;
  else
    select payable_id as entry_id, financial_account_id, amount, paid_at, note, reversed_at into v_old
      from public.payable_payments where id = p_payment_id and organization_id = v_org;
  end if;
  if v_old.entry_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_old.reversed_at is not null then raise exception 'QARVON_PAYMENT_ALREADY_REVERSED'; end if;
  v_entry := v_old.entry_id;
  -- pagamentos não são atualizáveis pelo papel; as RPCs de estorno travam o título
  if p_type = 'REVENUE' then
    perform 1 from public.receivables where id = v_entry and organization_id = v_org for update;
    perform public.reverse_receivable_payment(p_payment_id);
    perform public.register_receivable_payment(v_entry, p_account_id, v_old.amount, p_paid_at, v_old.note);
  else
    perform 1 from public.payables where id = v_entry and organization_id = v_org for update;
    perform public.reverse_payable_payment(p_payment_id);
    perform public.register_payable_payment(v_entry, p_account_id, v_old.amount, p_paid_at, v_old.note);
  end if;
  insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
    values (v_org, p_type, v_entry, 'PAYMENT_CORRECTED', jsonb_build_object(
      'payment_id', p_payment_id, 'amount', v_old.amount,
      'account', jsonb_build_object('from', v_old.financial_account_id, 'to', p_account_id),
      'paid_at', jsonb_build_object('from', v_old.paid_at, 'to', p_paid_at)), p_reason);
end $$;

-- Estorno com motivo (reaproveita a RPC existente).
create or replace function public.reverse_entry_payment(p_type text, p_payment_id uuid, p_reason text)
returns void language plpgsql security invoker set search_path = public
as $$
declare v_org uuid := public.finance_entry_admin(); v_entry uuid;
begin
  if p_type not in ('REVENUE','EXPENSE') or p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  if p_type = 'REVENUE' then
    select receivable_id into v_entry from public.receivable_payments where id = p_payment_id and organization_id = v_org;
    perform public.reverse_receivable_payment(p_payment_id);
  else
    select payable_id into v_entry from public.payable_payments where id = p_payment_id and organization_id = v_org;
    perform public.reverse_payable_payment(p_payment_id);
  end if;
  insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
    values (v_org, p_type, v_entry, 'PAYMENT_REVERSED', jsonb_build_object('payment_id', p_payment_id), p_reason);
end $$;

-- Cancelamento (sem pagamentos ativos, garantido por guard_financial_title) ou
-- exclusão (somente título manual/importado que nunca teve pagamento).
-- SECURITY DEFINER: não há policy de DELETE nos títulos (exclusão direta pela API
-- segue proibida); só esta rotina exclui, após exigir ADMIN e registrar a trilha.
create or replace function public.remove_financial_entry(p_type text, p_id uuid, p_mode text, p_reason text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_org uuid := public.finance_entry_admin();
  v_table text := case p_type when 'REVENUE' then 'receivables' when 'EXPENSE' then 'payables' end;
  v_pay text := case p_type when 'REVENUE' then 'receivable_payments' else 'payable_payments' end;
  v_fk text := case p_type when 'REVENUE' then 'receivable_id' else 'payable_id' end;
  v_row jsonb; v_n int;
begin
  if v_table is null or p_mode not in ('CANCEL','DELETE') or p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'QARVON_INVALID_INPUT';
  end if;
  execute format('select to_jsonb(t) from public.%I t where id = $1 and organization_id = $2 for update', v_table)
    into v_row using p_id, v_org;
  if v_row is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if p_mode = 'CANCEL' then
    if v_row->>'status' = 'CANCELLED' then raise exception 'QARVON_ENTRY_CANCELLED'; end if;
    execute format('update public.%I set status = ''CANCELLED'' where id = $1', v_table) using p_id;
  else
    if v_row->>'contract_id' is not null or v_row->>'recurring_template_id' is not null
       or v_row->>'recurring_expense_template_id' is not null then
      raise exception 'QARVON_GENERATED_LOCKED'; -- gerado: cancele, não exclua
    end if;
    execute format('select count(*) from public.%I where %I = $1', v_pay, v_fk) into v_n using p_id; -- inclui estornados
    if v_n > 0 then raise exception 'QARVON_HAS_PAYMENTS'; end if;
    execute format('delete from public.%I where id = $1 and organization_id = $2', v_table) using p_id, v_org;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'QARVON_NOT_FOUND'; end if;
  end if;
  insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
    values (v_org, p_type, p_id, case p_mode when 'CANCEL' then 'CANCELLED' else 'DELETED' end,
      case p_mode when 'DELETE' then v_row else jsonb_build_object('status', jsonb_build_object('from', v_row->>'status', 'to', 'CANCELLED')) end,
      p_reason);
end $$;

revoke all on function public.finance_entry_admin() from public, anon;
revoke all on function public.update_financial_entry(text, uuid, jsonb, text) from public, anon;
revoke all on function public.correct_entry_payment(text, uuid, uuid, date, text) from public, anon;
revoke all on function public.reverse_entry_payment(text, uuid, text) from public, anon;
revoke all on function public.remove_financial_entry(text, uuid, text, text) from public, anon;
grant execute on function public.finance_entry_admin() to authenticated;
grant execute on function public.update_financial_entry(text, uuid, jsonb, text) to authenticated;
grant execute on function public.correct_entry_payment(text, uuid, uuid, date, text) to authenticated;
grant execute on function public.reverse_entry_payment(text, uuid, text) to authenticated;
grant execute on function public.remove_financial_entry(text, uuid, text, text) to authenticated;
