-- Corrige uma falha real de atomicidade em pagamentos parciais
-- concorrentes (Etapa 4 — Consolidação financeira). O fluxo anterior
-- (lib/finance/mutations.ts: registerReceivablePayment/
-- registerPayablePayment) fazia, em três passos na aplicação, sem
-- nenhum lock: (1) ler o total já pago, (2) validar que o novo pagamento
-- não excede o valor, (3) inserir o pagamento e só então recalcular o
-- status a partir do total lido no passo 1 (não um total re-consultado
-- depois do insert). Duas chamadas concorrentes para a MESMA conta
-- liam o mesmo total "antigo" antes de qualquer uma commitar, cada uma
-- passava a validação individualmente, e as duas inserções concluíam —
-- resultado: mais pago do que o valor da conta (overpayment), e o
-- status final dependia de qual UPDATE corresse por último, não do
-- total real.
--
-- Correção: toda a operação passa a ser uma única RPC SECURITY DEFINER,
-- mesmo padrão de search_path vazio e resolução de organização via
-- auth.uid() já usado em admin_update_team_member/
-- upsert_meta_marketing_integration. O `select ... for update` trava a
-- linha da conta (receivable/payable) pela duração da transação da RPC —
-- uma segunda chamada concorrente para a MESMA conta bloqueia até a
-- primeira commitar, e só então lê o total já pago (agora incluindo o
-- pagamento que acabou de ser inserido), tornando a validação e o
-- recálculo de status atômicos de verdade. Chamadas para contas
-- DIFERENTES nunca se bloqueiam entre si (lock é por linha, não por
-- tabela).
create or replace function public.register_receivable_payment(
  p_receivable_id uuid,
  p_financial_account_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_note text
) returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_org_id uuid;
  v_receivable public.receivables;
  v_total_paid numeric;
  v_row public.receivables;
begin
  select organization_id into v_caller_org_id
    from public.profiles where id = auth.uid() and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_amount is null or p_amount <= 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_receivable
    from public.receivables
    where id = p_receivable_id and organization_id = v_caller_org_id
    for update;
  if v_receivable.id is null then
    perform public.raise_qarvon_error('QARVON_RECEIVABLE_NOT_FOUND');
  end if;
  if v_receivable.status = 'CANCELLED' then
    perform public.raise_qarvon_error('QARVON_RECEIVABLE_CANCELLED');
  end if;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.receivable_payments
    where receivable_id = p_receivable_id;

  if v_total_paid + p_amount > v_receivable.amount + 0.01 then
    perform public.raise_qarvon_error('QARVON_PAYMENT_EXCEEDS_AMOUNT');
  end if;

  insert into public.receivable_payments
    (organization_id, receivable_id, financial_account_id, amount, paid_at, note)
  values
    (v_caller_org_id, p_receivable_id, p_financial_account_id, p_amount, p_paid_at, p_note);

  update public.receivables
    set status = case
      when v_total_paid + p_amount >= amount - 0.01 then 'PAID'::public.receivable_status
      else 'PARTIALLY_PAID'::public.receivable_status
    end
    where id = p_receivable_id
    returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text) from public;
revoke execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text) from anon;
revoke execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text) from service_role;
grant execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text) to authenticated;

create or replace function public.register_payable_payment(
  p_payable_id uuid,
  p_financial_account_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_note text
) returns public.payables
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_org_id uuid;
  v_payable public.payables;
  v_total_paid numeric;
  v_row public.payables;
begin
  select organization_id into v_caller_org_id
    from public.profiles where id = auth.uid() and active;
  if v_caller_org_id is null then
    perform public.raise_qarvon_error('QARVON_NO_ACCESS');
  end if;

  if p_amount is null or p_amount <= 0 then
    perform public.raise_qarvon_error('QARVON_INVALID_INPUT');
  end if;

  select * into v_payable
    from public.payables
    where id = p_payable_id and organization_id = v_caller_org_id
    for update;
  if v_payable.id is null then
    perform public.raise_qarvon_error('QARVON_PAYABLE_NOT_FOUND');
  end if;
  if v_payable.status = 'CANCELLED' then
    perform public.raise_qarvon_error('QARVON_PAYABLE_CANCELLED');
  end if;

  select coalesce(sum(amount), 0) into v_total_paid
    from public.payable_payments
    where payable_id = p_payable_id;

  if v_total_paid + p_amount > v_payable.amount + 0.01 then
    perform public.raise_qarvon_error('QARVON_PAYMENT_EXCEEDS_AMOUNT');
  end if;

  insert into public.payable_payments
    (organization_id, payable_id, financial_account_id, amount, paid_at, note)
  values
    (v_caller_org_id, p_payable_id, p_financial_account_id, p_amount, p_paid_at, p_note);

  update public.payables
    set status = case
      when v_total_paid + p_amount >= amount - 0.01 then 'PAID'::public.payable_status
      else 'PARTIALLY_PAID'::public.payable_status
    end
    where id = p_payable_id
    returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) from public;
revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) from anon;
revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) from service_role;
grant execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) to authenticated;
