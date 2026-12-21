-- Exclusão controlada: prévia de impacto + execução atômica, auditada e restrita a ADMIN da própria organização.
-- A existência de dependências deixa de ser bloqueio: cada entidade define o que é excluído (dependentes exclusivos),
-- desvinculado (registros independentes) e preservado. Nada de ON DELETE CASCADE novo; nenhuma policy/grant de DELETE direto
-- é criada: o único caminho é deletion_execute(), que revalida o impacto (impressão digital) no momento da confirmação.
-- Aditiva. Não altera dados existentes. Funções antigas (delete_lead_permanently, delete_client_permanently,
-- remove_financial_entry) permanecem intactas e deixam de ser usadas pela aplicação.
-- Pré-validação: select to_regclass('public.deletion_audit');  -- nulo
do $$ begin
  if to_regclass('public.deletion_audit') is not null then raise exception 'deletion_audit já existe.'; end if;
end $$;

-- Auditoria: responsável, data, entidade, impacto. Sem nomes nem dados pessoais (só ids e contagens/valores agregados).
create table public.deletion_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  entity_type text not null,
  entity_id uuid not null,                     -- sem FK: o registro deixa de existir
  mode text not null default 'DELETE' check (mode in ('DELETE','CANCEL')),
  status text not null default 'COMPLETED' check (status in ('COMPLETED','EXTERNAL_FAILED')),
  reason text,
  impact jsonb not null default '{}'::jsonb,
  actor_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index deletion_audit_org_idx on public.deletion_audit (organization_id, created_at desc);
alter table public.deletion_audit enable row level security;
revoke all on public.deletion_audit from anon, authenticated;
grant select on public.deletion_audit to authenticated;
grant all on public.deletion_audit to service_role;
create policy deletion_audit_select on public.deletion_audit for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

-- ---------------------------------------------------------------- helpers internos (sem acesso pela API)
create or replace function public._del_n(p_table text, p_col text, p_id uuid, p_org uuid, p_extra text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I where %I = $1 and organization_id = $2 %s', p_table, p_col, coalesce('and ' || p_extra, ''))
    into n using p_id, p_org;
  return n;
end $$;

create or replace function public._del_item(p_key text, p_label text, p_n bigint, p_amount numeric default null)
returns jsonb language sql immutable set search_path = '' as $$
  select case when coalesce(p_n, 0) > 0 then jsonb_build_object('key', p_key, 'label', p_label, 'count', p_n)
              || case when p_amount is not null then jsonb_build_object('amount', p_amount) else '{}'::jsonb end end
$$;

create or replace function public._del_list(p_items jsonb[]) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(i), '[]'::jsonb) from unnest(p_items) i where i is not null
$$;

-- ---------------------------------------------------------------- prévias
create or replace function public._del_pv_lead(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.leads; v_deals bigint; v_tcv numeric; v_mrr numeric; v_clients bigint; v_props bigint; v_props_val numeric;
begin
  select * into l from public.leads where id = p_id and organization_id = p_org;
  if l.id is null then return null; end if;
  select count(*), coalesce(sum(tcv), 0), coalesce(sum(mrr), 0), count(distinct client_id) into v_deals, v_tcv, v_mrr, v_clients from public.deals where lead_id = p_id and organization_id = p_org;
  select count(*), coalesce(sum(total_value), 0) into v_props, v_props_val from public.proposals where lead_id = p_id and organization_id = p_org;
  return jsonb_build_object('name', l.name,
    'delete', public._del_list(array[
      public._del_item('lead_activities', 'Atividades', public._del_n('lead_activities', 'lead_id', p_id, p_org)),
      public._del_item('lead_stage_history', 'Mudanças de etapa', public._del_n('lead_stage_history', 'lead_id', p_id, p_org)),
      public._del_item('lead_submissions', 'Respostas de formulário/envios', public._del_n('lead_submissions', 'lead_id', p_id, p_org)),
      public._del_item('deals', 'Oportunidades/negócios (valor total do contrato)', v_deals, v_tcv),
      public._del_item('proposals', 'Propostas', v_props, v_props_val),
      public._del_item('public_bookings', 'Reservas de agendamento do lead', public._del_n('public_bookings', 'lead_id', p_id, p_org)),
      public._del_item('public_booking_links', 'Links de agendamento do lead', public._del_n('public_booking_links', 'lead_id', p_id, p_org))]),
    'unlink', public._del_list(array[
      public._del_item('form_sessions', 'Sessões de formulário (mantidas, sem o lead)', public._del_n('form_sessions', 'lead_id', p_id, p_org)),
      public._del_item('appointments', 'Compromissos da agenda (mantidos, sem o lead)', public._del_n('appointments', 'lead_id', p_id, p_org)),
      public._del_item('calc_sessions', 'Sessões da calculadora (mantidas, sem o lead)', public._del_n('calc_sessions', 'lead_id', p_id, p_org)),
      public._del_item('growth_simulations', 'Simulações da calculadora (mantidas, sem o lead)', public._del_n('growth_simulations', 'lead_id', p_id, p_org)),
      public._del_item('form_meta_events', 'Eventos de rastreamento de formulário (mantidos, sem o lead)', public._del_n('form_meta_events', 'lead_id', p_id, p_org)),
      public._del_item('contracts', 'Contratos originados de propostas deste lead (mantidos, sem a proposta)',
        (select count(*) from public.contracts c where c.organization_id = p_org and c.proposal_id in (select id from public.proposals where lead_id = p_id)))]),
    'preserve', public._del_list(array[public._del_item('clients', 'Clientes originados deste lead (permanecem independentes)', v_clients)]),
    'consequences', jsonb_build_array('O histórico comercial do lead, inclusive negócios ganhos ou perdidos, deixa de existir; a auditoria registra apenas contagens.',
      'Funis, métricas comerciais e o dashboard deixam de contar este lead e seus negócios.'),
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_form(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.public_forms; v_sess bigint; v_done bigint; v_leads bigint;
begin
  select * into f from public.public_forms where id = p_id and organization_id = p_org;
  if f.id is null then return null; end if;
  select count(*), count(*) filter (where completed_at is not null), count(distinct lead_id) into v_sess, v_done, v_leads from public.form_sessions where form_id = p_id and organization_id = p_org;
  return jsonb_build_object('name', f.name,
    'delete', public._del_list(array[
      public._del_item('public_form_versions', 'Versões do formulário', public._del_n('public_form_versions', 'form_id', p_id, p_org)),
      public._del_item('form_sessions', 'Sessões de resposta (' || v_done || ' concluídas)', v_sess),
      public._del_item('form_events', 'Eventos de rastreamento', (select count(*) from public.form_events e where e.organization_id = p_org and e.session_id in (select id from public.form_sessions where form_id = p_id))),
      public._del_item('form_consents', 'Consentimentos registrados', (select count(*) from public.form_consents e where e.organization_id = p_org and e.session_id in (select id from public.form_sessions where form_id = p_id))),
      public._del_item('booking_session_links', 'Links de agendamento gerados pelas sessões', (select count(*) from public.booking_session_links e where e.organization_id = p_org and e.form_session_id in (select id from public.form_sessions where form_id = p_id))),
      public._del_item('form_ingest_failures', 'Falhas de recebimento registradas', (select count(*) from public.form_ingest_failures e where e.organization_id = p_org and e.form_slug = f.slug))]),
    'unlink', public._del_list(array[
      public._del_item('public_bookings', 'Reservas de agendamento (mantidas, sem a sessão de origem)', (select count(*) from public.public_bookings b where b.organization_id = p_org and b.form_session_id in (select id from public.form_sessions where form_id = p_id)))]),
    'preserve', public._del_list(array[public._del_item('leads', 'Leads gerados por este formulário (permanecem no CRM)', v_leads)]),
    'consequences', jsonb_build_array(case when f.status = 'PUBLISHED' then 'O formulário está publicado: o link público será desativado e deixará de abrir.' else 'O formulário não está publicado.' end,
      'As respostas e o rastreamento do formulário deixam de existir; os leads continuam no CRM.'),
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_client(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.clients; r_np bigint; r_np_amt numeric; r_p bigint; r_p_amt numeric; r_p_paid numeric; p_np bigint; p_np_amt numeric; p_p bigint; p_p_amt numeric; p_p_paid numeric; v_c bigint; v_c_val numeric; v_s bigint; v_s_val numeric; v_b bigint; v_b_val numeric;
begin
  select * into c from public.clients where id = p_id and organization_id = p_org;
  if c.id is null then return null; end if;
  select count(*) filter (where not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)),
         coalesce(sum(amount) filter (where not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)), 0),
         count(*) filter (where exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)),
         coalesce(sum(amount) filter (where exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)), 0),
         coalesce((select sum(x.amount) from public.receivable_payments x join public.receivables rr on rr.id = x.receivable_id where rr.client_id = p_id and rr.organization_id = p_org and x.reversed_at is null), 0)
    into r_np, r_np_amt, r_p, r_p_amt, r_p_paid from public.receivables r where r.client_id = p_id and r.organization_id = p_org;
  select count(*) filter (where not exists (select 1 from public.payable_payments x where x.payable_id = r.id)),
         coalesce(sum(amount) filter (where not exists (select 1 from public.payable_payments x where x.payable_id = r.id)), 0),
         count(*) filter (where exists (select 1 from public.payable_payments x where x.payable_id = r.id)),
         coalesce(sum(amount) filter (where exists (select 1 from public.payable_payments x where x.payable_id = r.id)), 0),
         coalesce((select sum(x.amount) from public.payable_payments x join public.payables rr on rr.id = x.payable_id where rr.client_id = p_id and rr.organization_id = p_org and x.reversed_at is null), 0)
    into p_np, p_np_amt, p_p, p_p_amt, p_p_paid from public.payables r where r.client_id = p_id and r.organization_id = p_org;
  select count(*), coalesce(sum(monthly_value), 0) into v_c, v_c_val from public.contracts where client_id = p_id and organization_id = p_org;
  select count(*), coalesce(sum(amount), 0) into v_s, v_s_val from public.client_services where client_id = p_id and organization_id = p_org and active;
  select count(*), coalesce(sum(planned_amount + extra_adjustments), 0) into v_b, v_b_val from public.budget_periods where client_id = p_id and organization_id = p_org;
  return jsonb_build_object('name', c.trade_name,
    'delete', public._del_list(array[
      public._del_item('contracts', 'Contratos (com versões, histórico e aditivos) — valor mensal somado', v_c, v_c_val),
      public._del_item('client_services', 'Serviços contratados (todos; valor dos ativos)', public._del_n('client_services', 'client_id', p_id, p_org), v_s_val),
      public._del_item('client_service_events', 'Histórico de serviços', public._del_n('client_service_events', 'client_id', p_id, p_org)),
      public._del_item('production_tasks', 'Tarefas de produção (com comentários e histórico)', public._del_n('production_tasks', 'client_id', p_id, p_org)),
      public._del_item('budget_periods', 'Períodos de verba de anúncios (valor planejado + aportes)', v_b, v_b_val),
      public._del_item('receivables_open', 'Contas a receber SEM pagamentos (valor)', r_np, r_np_amt),
      public._del_item('payables_open', 'Contas a pagar SEM pagamentos (valor)', p_np, p_np_amt),
      public._del_item('client_alignment_meetings', 'Reuniões de alinhamento', public._del_n('client_alignment_meetings', 'client_id', p_id, p_org)),
      public._del_item('client_classification_history', 'Histórico de classificação', public._del_n('client_classification_history', 'client_id', p_id, p_org)),
      public._del_item('client_internal_owners', 'Responsáveis internos', public._del_n('client_internal_owners', 'client_id', p_id, p_org)),
      public._del_item('client_ltv_records', 'Registros de LTV', public._del_n('client_ltv_records', 'client_id', p_id, p_org)),
      public._del_item('performance_profiles', 'Perfis de performance', public._del_n('performance_profiles', 'client_id', p_id, p_org)),
      public._del_item('meta_marketing_alerts', 'Alertas de tráfego', public._del_n('meta_marketing_alerts', 'client_id', p_id, p_org)),
      public._del_item('optimization_logs', 'Registros de otimização', public._del_n('optimization_logs', 'client_id', p_id, p_org))]),
    'unlink', public._del_list(array[
      public._del_item('receivables_paid', 'Contas a receber COM recebimentos (mantidas e desvinculadas; valor, já recebido ' || r_p_paid || ')', r_p, r_p_amt),
      public._del_item('payables_paid', 'Contas a pagar COM pagamentos (mantidas e desvinculadas; valor, já pago ' || p_p_paid || ')', p_p, p_p_amt),
      public._del_item('ad_accounts', 'Contas de anúncios (mantidas, sem cliente; métricas preservadas)', public._del_n('ad_accounts', 'client_id', p_id, p_org)),
      public._del_item('appointments', 'Compromissos da agenda (mantidos, sem cliente)', public._del_n('appointments', 'client_id', p_id, p_org)),
      public._del_item('deals', 'Negócios (mantidos, sem cliente)', public._del_n('deals', 'client_id', p_id, p_org)),
      public._del_item('recurring_expense_templates', 'Despesas recorrentes (mantidas, sem cliente)', public._del_n('recurring_expense_templates', 'client_id', p_id, p_org))]),
    'preserve', '[]'::jsonb,
    'consequences', jsonb_build_array('MRR, ARR e contratos do cliente deixam de ser contados.',
      'Movimentações financeiras já realizadas (recebimentos e pagamentos) são preservadas para manter caixa e saldos íntegros; apenas perdem o vínculo com o cliente.',
      'Leads que originaram este cliente permanecem no CRM.'),
    'external', '[]'::jsonb);
end $$;

-- Lançamentos financeiros: p_type = 'REVENUE' | 'EXPENSE'
create or replace function public._del_pv_entry(p_type text, p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_pay text := case p_type when 'REVENUE' then 'receivable_payments' else 'payable_payments' end;
  v_fk text := case p_type when 'REVENUE' then 'receivable_id' else 'payable_id' end;
  v_tbl text := case p_type when 'REVENUE' then 'receivables' else 'payables' end;
  v_n bigint; v_act bigint; v_act_amt numeric; v_rev bigint; v_gen boolean; v_recon boolean; v_mode text; v_status text; v_label text;
begin
  execute format('select to_jsonb(t) from public.%I t where id = $1 and organization_id = $2', v_tbl) into v_row using p_id, p_org;
  if v_row is null then return null; end if;
  execute format('select count(*), count(*) filter (where reversed_at is null), coalesce(sum(amount) filter (where reversed_at is null), 0), count(*) filter (where reversed_at is not null) from public.%I where %I = $1', v_pay, v_fk)
    into v_n, v_act, v_act_amt, v_rev using p_id;
  v_gen := (v_row->>'contract_id') is not null or (v_row->>'recurring_template_id') is not null or (v_row->>'recurring_expense_template_id') is not null;
  execute format('select exists (select 1 from public.%I p join public.account_reconciliations r on r.account_id = p.financial_account_id and r.organization_id = p.organization_id and r.as_of >= p.paid_at where p.%I = $1)', v_pay, v_fk)
    into v_recon using p_id;
  v_status := v_row->>'status';
  v_mode := case when v_gen or v_recon then 'CANCEL' else 'DELETE' end;
  v_label := case p_type when 'REVENUE' then 'recebimentos' else 'pagamentos' end;
  if v_mode = 'CANCEL' and v_status = 'CANCELLED' and v_act = 0 then
    return jsonb_build_object('name', v_row->>'description', 'mode', 'CANCEL', 'blocked', 'Este lançamento já está cancelado e mantido no histórico (gerado por contrato/recorrência ou conciliado).',
      'delete', '[]'::jsonb, 'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
  end if;
  return jsonb_build_object('name', v_row->>'description', 'mode', v_mode, 'amount', (v_row->>'amount')::numeric,
    'delete', case when v_mode = 'DELETE' then public._del_list(array[
        public._del_item('payments', initcap(v_label) || ' vinculados (valor ativo; ' || v_rev || ' já estornados)', v_n, v_act_amt),
        public._del_item('splits', 'Rateios por categoria', case p_type when 'REVENUE' then public._del_n('receivable_category_splits', 'receivable_id', p_id, p_org) else 0 end),
        public._del_item('entry', 'O próprio lançamento (valor)', 1, (v_row->>'amount')::numeric)]) else '[]'::jsonb end,
    'unlink', case when v_mode = 'CANCEL' then public._del_list(array[
        public._del_item('payments_reversed', initcap(v_label) || ' ativos serão ESTORNADOS (valor)', v_act, v_act_amt),
        public._del_item('entry_cancelled', 'O lançamento será CANCELADO e mantido no histórico (valor)', 1, (v_row->>'amount')::numeric)]) else '[]'::jsonb end,
    'preserve', '[]'::jsonb,
    'consequences', case when v_mode = 'DELETE' then jsonb_build_array('Saldo das contas, fluxo de caixa, contas a pagar/receber, dashboard e cockpit são recalculados sem este lançamento e seus ' || v_label || '.')
      else jsonb_build_array('Este lançamento ' || case when v_gen then 'foi gerado por contrato ou recorrência' else 'tem movimentação conciliada' end || ': não pode ser apagado do histórico contábil. Os ' || v_label || ' ativos são estornados (registro mantido) e o lançamento é cancelado.',
        'Saldos, fluxo de caixa e indicadores deixam de contar o valor estornado.') end,
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_appointment(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_id and organization_id = p_org;
  if a.id is null then return null; end if;
  return jsonb_build_object('name', a.title,
    'delete', public._del_list(array[
      public._del_item('appointment_attendees', 'Participantes', public._del_n('appointment_attendees', 'appointment_id', p_id, p_org)),
      public._del_item('appointment_action_tokens', 'Links de gerenciamento do convite', public._del_n('appointment_action_tokens', 'appointment_id', p_id, p_org)),
      public._del_item('public_bookings', 'Reserva de agendamento público', public._del_n('public_bookings', 'appointment_id', p_id, p_org)),
      public._del_item('production_task_recordings', 'Vínculos com tarefas de gravação (a tarefa é mantida)', public._del_n('production_task_recordings', 'appointment_id', p_id, p_org))]),
    'unlink', public._del_list(array[
      public._del_item('public_booking_links', 'Links de agendamento (mantidos, sem o compromisso)', public._del_n('public_booking_links', 'appointment_id', p_id, p_org)),
      public._del_item('rescheduled', 'Compromissos remarcados a partir deste (mantidos)', public._del_n('appointments', 'rescheduled_from_appointment_id', p_id, p_org))]),
    'preserve', '[]'::jsonb,
    'consequences', jsonb_build_array('O compromisso some da Agenda e do calendário editorial.'),
    'external', case when a.google_event_id is not null then jsonb_build_array(jsonb_build_object('kind', 'google_calendar', 'owner_profile_id', a.owner_profile_id, 'event_id', a.google_event_id)) else '[]'::jsonb end);
end $$;

create or replace function public._del_pv_contract(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.contracts; r_np bigint; r_np_amt numeric; r_p bigint; r_p_amt numeric;
begin
  select * into c from public.contracts where id = p_id and organization_id = p_org;
  if c.id is null then return null; end if;
  select count(*) filter (where not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)),
         coalesce(sum(amount) filter (where not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)), 0),
         count(*) filter (where exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)),
         coalesce(sum(amount) filter (where exists (select 1 from public.receivable_payments x where x.receivable_id = r.id)), 0)
    into r_np, r_np_amt, r_p, r_p_amt from public.receivables r where r.contract_id = p_id and r.organization_id = p_org;
  return jsonb_build_object('name', c.title,
    'delete', public._del_list(array[
      public._del_item('contract_versions', 'Versões do contrato', public._del_n('contract_versions', 'contract_id', p_id, p_org)),
      public._del_item('contract_status_history', 'Histórico de status', public._del_n('contract_status_history', 'contract_id', p_id, p_org)),
      public._del_item('contract_amendments', 'Aditivos', public._del_n('contract_amendments', 'contract_id', p_id, p_org)),
      public._del_item('contract_services', 'Vínculos com serviços', public._del_n('contract_services', 'contract_id', p_id, p_org)),
      public._del_item('receivables_open', 'Cobranças geradas SEM recebimentos (valor)', r_np, r_np_amt)]),
    'unlink', public._del_list(array[
      public._del_item('receivables_paid', 'Cobranças geradas COM recebimentos (mantidas e desvinculadas; valor)', r_p, r_p_amt),
      public._del_item('renewals', 'Contratos renovados a partir deste (mantidos)', public._del_n('contracts', 'renewed_from_contract_id', p_id, p_org))]),
    'preserve', public._del_list(array[public._del_item('client_services', 'Serviços do cliente (mantidos)', (select count(distinct client_service_id) from public.contract_services s where s.contract_id = p_id and s.organization_id = p_org))]),
    'consequences', jsonb_build_array('O valor mensal do contrato (' || coalesce(c.monthly_value, 0) || ') deixa de compor MRR/ARR contratual.'),
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_client_service(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.client_services; v_name text;
begin
  select * into s from public.client_services where id = p_id and organization_id = p_org;
  if s.id is null then return null; end if;
  select name into v_name from public.service_types where id = s.service_type_id;
  return jsonb_build_object('name', coalesce(v_name, 'Serviço'),
    'delete', public._del_list(array[
      public._del_item('client_service_events', 'Histórico do serviço', public._del_n('client_service_events', 'client_service_id', p_id, p_org)),
      public._del_item('contract_services', 'Vínculos com contratos (os contratos são mantidos)', public._del_n('contract_services', 'client_service_id', p_id, p_org)),
      public._del_item('service', 'O próprio serviço (valor)', 1, s.amount)]),
    'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb,
    'consequences', case when s.active then jsonb_build_array('O serviço está ativo: seu valor (' || s.amount || ') deixa de compor MRR/ARR.') else '[]'::jsonb end,
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_production_task(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.production_tasks;
begin
  select * into t from public.production_tasks where id = p_id and organization_id = p_org;
  if t.id is null then return null; end if;
  return jsonb_build_object('name', t.title,
    'delete', public._del_list(array[
      public._del_item('production_task_comments', 'Comentários', public._del_n('production_task_comments', 'task_id', p_id, p_org)),
      public._del_item('production_task_stage_history', 'Histórico de etapas', public._del_n('production_task_stage_history', 'task_id', p_id, p_org)),
      public._del_item('production_task_recordings', 'Vínculos com compromissos de gravação (os compromissos são mantidos)', public._del_n('production_task_recordings', 'production_task_id', p_id, p_org))]),
    'unlink', public._del_list(array[public._del_item('recurrence', 'Tarefas recorrentes geradas a partir desta (mantidas)', public._del_n('production_tasks', 'recurrence_source_task_id', p_id, p_org))]),
    'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_ad_account(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.ad_accounts; v_spend numeric; v_rows bigint;
begin
  select * into a from public.ad_accounts where id = p_id and organization_id = p_org;
  if a.id is null then return null; end if;
  select count(*), coalesce(sum(spend) filter (where entity_type = 'AD_ACCOUNT'), 0) into v_rows, v_spend from public.ad_metrics_daily where ad_account_id = p_id and organization_id = p_org;
  return jsonb_build_object('name', a.name,
    'delete', public._del_list(array[
      public._del_item('ad_metrics_daily', 'Métricas diárias sincronizadas (gasto total da conta)', v_rows, v_spend),
      public._del_item('campaigns', 'Campanhas', public._del_n('campaigns', 'ad_account_id', p_id, p_org)),
      public._del_item('ad_sets', 'Conjuntos de anúncios', public._del_n('ad_sets', 'ad_account_id', p_id, p_org)),
      public._del_item('ads', 'Anúncios', public._del_n('ads', 'ad_account_id', p_id, p_org)),
      public._del_item('sync_log', 'Registros de sincronização', public._del_n('sync_log', 'ad_account_id', p_id, p_org)),
      public._del_item('budget_period_accounts', 'Vínculos com períodos de verba (os períodos são mantidos)', public._del_n('budget_period_accounts', 'ad_account_id', p_id, p_org)),
      public._del_item('ad_budget', 'Configurações, lançamentos e eventos de verba da conta', public._del_n('ad_budget_entries', 'ad_account_id', p_id, p_org) + public._del_n('ad_budget_settings', 'ad_account_id', p_id, p_org) + public._del_n('ad_budget_events', 'ad_account_id', p_id, p_org))]),
    'unlink', public._del_list(array[
      public._del_item('performance_profiles', 'Perfis de performance (mantidos, sem a conta)', public._del_n('performance_profiles', 'ad_account_id', p_id, p_org)),
      public._del_item('report_templates', 'Modelos de relatório (mantidos, sem a conta)', public._del_n('report_templates', 'ad_account_id', p_id, p_org))]),
    'preserve', '[]'::jsonb,
    'consequences', jsonb_build_array('A conta some das telas de tráfego, verba e performance. Para sincronizar de novo será preciso reimportá-la da Meta.'),
    'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_amendment(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.contract_amendments;
begin
  select * into a from public.contract_amendments where id = p_id and organization_id = p_org;
  if a.id is null then return null; end if;
  if a.applied_at is not null then
    return jsonb_build_object('name', 'Aditivo ' || a.number, 'blocked', 'Este aditivo já foi aplicado e alterou o valor do contrato. Para revertê-lo, registre um novo aditivo com o valor anterior (preserva o histórico contratual).',
      'delete', '[]'::jsonb, 'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
  end if;
  return jsonb_build_object('name', 'Aditivo ' || a.number, 'delete', public._del_list(array[public._del_item('amendment', 'O aditivo (ainda não aplicado; variação mensal)', 1, a.monthly_delta)]),
    'unlink', '[]'::jsonb, 'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
end $$;

create or replace function public._del_pv_proposal(p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.proposals;
begin
  select * into p from public.proposals where id = p_id and organization_id = p_org;
  if p.id is null then return null; end if;
  return jsonb_build_object('name', p.title,
    'delete', public._del_list(array[public._del_item('proposal_items', 'Itens da proposta', public._del_n('proposal_items', 'proposal_id', p_id, p_org), p.total_value)]),
    'unlink', public._del_list(array[public._del_item('contracts', 'Contratos gerados desta proposta (mantidos, sem a proposta)', public._del_n('contracts', 'proposal_id', p_id, p_org))]),
    'preserve', '[]'::jsonb, 'consequences', '[]'::jsonb, 'external', '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- despacho público
create or replace function public._del_preview(p_entity text, p_id uuid, p_org uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare j jsonb;
begin
  j := case p_entity
    when 'lead' then public._del_pv_lead(p_id, p_org)
    when 'form' then public._del_pv_form(p_id, p_org)
    when 'client' then public._del_pv_client(p_id, p_org)
    when 'receivable' then public._del_pv_entry('REVENUE', p_id, p_org)
    when 'payable' then public._del_pv_entry('EXPENSE', p_id, p_org)
    when 'appointment' then public._del_pv_appointment(p_id, p_org)
    when 'contract' then public._del_pv_contract(p_id, p_org)
    when 'client_service' then public._del_pv_client_service(p_id, p_org)
    when 'production_task' then public._del_pv_production_task(p_id, p_org)
    when 'ad_account' then public._del_pv_ad_account(p_id, p_org)
    when 'amendment' then public._del_pv_amendment(p_id, p_org)
    when 'proposal' then public._del_pv_proposal(p_id, p_org)
    else null end;
  if j is null then return null; end if;
  -- impressão digital do impacto (sem o nome): muda se qualquer contagem/valor/modo mudar
  return j || jsonb_build_object('entity', p_entity, 'id', p_id,
    'fingerprint', md5((j - 'name')::text));
end $$;

create or replace function public.deletion_preview(p_entity text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.current_profile_organization_id(); j jsonb;
begin
  if v_org is null or public.current_profile_role() is distinct from 'ADMIN' then raise exception 'QARVON_FORBIDDEN' using errcode = '42501'; end if;
  j := public._del_preview(p_entity, p_id, v_org);
  if j is null then raise exception 'QARVON_NOT_FOUND'; end if;
  return j;
end $$;

-- ---------------------------------------------------------------- execuções (cada uma roda dentro da transação do chamador)
create or replace function public._del_ex_lead(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.conversion_events where deal_id in (select id from public.deals where lead_id = p_id and organization_id = p_org) and organization_id = p_org;
  delete from public.deals where lead_id = p_id and organization_id = p_org;
  update public.contracts set proposal_id = null where organization_id = p_org and proposal_id in (select id from public.proposals where lead_id = p_id and organization_id = p_org);
  delete from public.proposal_items where organization_id = p_org and proposal_id in (select id from public.proposals where lead_id = p_id and organization_id = p_org);
  delete from public.proposals where lead_id = p_id and organization_id = p_org;
  delete from public.public_booking_events where organization_id = p_org and booking_id in (select id from public.public_bookings where lead_id = p_id and organization_id = p_org);
  delete from public.public_bookings where lead_id = p_id and organization_id = p_org;
  delete from public.public_booking_links where lead_id = p_id and organization_id = p_org;
  delete from public.lead_attribution where organization_id = p_org and submission_id in (select id from public.lead_submissions where lead_id = p_id and organization_id = p_org);
  delete from public.lead_submissions where lead_id = p_id and organization_id = p_org;
  delete from public.lead_activities where lead_id = p_id and organization_id = p_org;
  delete from public.lead_stage_history where lead_id = p_id and organization_id = p_org;
  update public.form_sessions set lead_id = null where lead_id = p_id and organization_id = p_org;
  update public.appointments set lead_id = null where lead_id = p_id and organization_id = p_org;
  update public.calc_sessions set lead_id = null where lead_id = p_id and organization_id = p_org;
  update public.growth_simulations set lead_id = null where lead_id = p_id and organization_id = p_org;
  update public.form_meta_events set lead_id = null where lead_id = p_id and organization_id = p_org;
  delete from public.leads where id = p_id and organization_id = p_org;
end $$;

create or replace function public._del_ex_form(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  -- 1) desativa o acesso público
  update public.public_forms set status = 'ARCHIVED', published_version_id = null where id = p_id and organization_id = p_org returning slug into v_slug;
  -- 2) dependências
  delete from public.form_events where organization_id = p_org and session_id in (select id from public.form_sessions where form_id = p_id);
  delete from public.form_consents where organization_id = p_org and session_id in (select id from public.form_sessions where form_id = p_id);
  delete from public.booking_session_links where organization_id = p_org and form_session_id in (select id from public.form_sessions where form_id = p_id);
  update public.public_bookings set form_session_id = null where organization_id = p_org and form_session_id in (select id from public.form_sessions where form_id = p_id);
  delete from public.form_sessions where form_id = p_id and organization_id = p_org;
  delete from public.public_form_versions where form_id = p_id and organization_id = p_org;
  delete from public.form_ingest_failures where organization_id = p_org and form_slug = v_slug;
  delete from public.public_forms where id = p_id and organization_id = p_org;
end $$;

-- Financeiro: exclui as cobranças/pagamentos do próprio cliente conforme a regra (sem pagamento = excluídas; com pagamento = desvinculadas)
create or replace function public._del_ex_client(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  -- cobranças sem pagamento (as geradas por contrato saem junto com os contratos)
  delete from public.receivable_category_splits where organization_id = p_org and receivable_id in (select id from public.receivables r where r.client_id = p_id and r.organization_id = p_org and not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id));
  delete from public.receivables r where r.client_id = p_id and r.organization_id = p_org and not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id);
  delete from public.payables r where r.client_id = p_id and r.organization_id = p_org and not exists (select 1 from public.payable_payments x where x.payable_id = r.id);
  -- com pagamento: mantém (caixa íntegro), perde o vínculo
  update public.receivables set client_id = null, contract_id = null where client_id = p_id and organization_id = p_org;
  update public.payables set client_id = null where client_id = p_id and organization_id = p_org;
  -- contratos
  perform public._del_ex_contract(c.id, p_org) from public.contracts c where c.client_id = p_id and c.organization_id = p_org order by c.created_at desc;
  update public.contracts set renewed_from_contract_id = null where organization_id = p_org and renewed_from_contract_id in (select id from public.contracts where client_id = p_id);
  -- serviços
  delete from public.client_service_events where client_id = p_id and organization_id = p_org;
  delete from public.contract_services where organization_id = p_org and client_service_id in (select id from public.client_services where client_id = p_id);
  delete from public.client_services where client_id = p_id and organization_id = p_org;
  -- produção
  perform public._del_ex_production_task(t.id, p_org) from public.production_tasks t where t.client_id = p_id and t.organization_id = p_org;
  -- verba / tráfego
  delete from public.budget_period_accounts where organization_id = p_org and budget_period_id in (select id from public.budget_periods where client_id = p_id);
  delete from public.budget_periods where client_id = p_id and organization_id = p_org;
  update public.ad_accounts set client_id = null where client_id = p_id and organization_id = p_org;
  delete from public.performance_campaign_links where organization_id = p_org and profile_id in (select id from public.performance_profiles where client_id = p_id) ;
  delete from public.performance_profiles where client_id = p_id and organization_id = p_org;
  delete from public.meta_marketing_alerts where client_id = p_id and organization_id = p_org;
  delete from public.optimization_logs where client_id = p_id and organization_id = p_org;
  -- relacionamento
  delete from public.client_alignment_meetings where client_id = p_id and organization_id = p_org;
  delete from public.client_classification_history where client_id = p_id and organization_id = p_org;
  delete from public.client_internal_owners where client_id = p_id and organization_id = p_org;
  delete from public.client_ltv_records where client_id = p_id and organization_id = p_org;
  update public.appointments set client_id = null where client_id = p_id and organization_id = p_org;
  update public.deals set client_id = null where client_id = p_id and organization_id = p_org;
  update public.recurring_expense_templates set client_id = null where client_id = p_id and organization_id = p_org;
  delete from public.clients where id = p_id and organization_id = p_org;
end $$;

create or replace function public._del_ex_contract(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.receivable_category_splits where organization_id = p_org and receivable_id in (select id from public.receivables r where r.contract_id = p_id and r.organization_id = p_org and not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id));
  delete from public.receivables r where r.contract_id = p_id and r.organization_id = p_org and not exists (select 1 from public.receivable_payments x where x.receivable_id = r.id);
  update public.receivables set contract_id = null where contract_id = p_id and organization_id = p_org;
  update public.contracts set renewed_from_contract_id = null where renewed_from_contract_id = p_id and organization_id = p_org;
  delete from public.contract_amendments where contract_id = p_id and organization_id = p_org;
  delete from public.contract_services where contract_id = p_id and organization_id = p_org;
  delete from public.contract_versions where contract_id = p_id and organization_id = p_org;
  delete from public.contract_status_history where contract_id = p_id and organization_id = p_org;
  delete from public.contracts where id = p_id and organization_id = p_org;
end $$;

create or replace function public._del_ex_production_task(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.production_task_comments where task_id = p_id and organization_id = p_org;
  delete from public.production_task_stage_history where task_id = p_id and organization_id = p_org;
  delete from public.production_task_recordings where production_task_id = p_id and organization_id = p_org;
  update public.production_tasks set recurrence_source_task_id = null where recurrence_source_task_id = p_id and organization_id = p_org;
  delete from public.production_tasks where id = p_id and organization_id = p_org;
end $$;

create or replace function public._del_ex_entry(p_type text, p_id uuid, p_org uuid, p_mode text, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare v_tbl text := case p_type when 'REVENUE' then 'receivables' else 'payables' end;
  v_pay text := case p_type when 'REVENUE' then 'receivable_payments' else 'payable_payments' end;
  v_fk text := case p_type when 'REVENUE' then 'receivable_id' else 'payable_id' end;
  v_row jsonb; r record; v_n int;
begin
  execute format('select to_jsonb(t) from public.%I t where id = $1 and organization_id = $2 for update', v_tbl) into v_row using p_id, p_org;
  if p_mode = 'CANCEL' then
    for r in execute format('select id from public.%I where %I = $1 and reversed_at is null', v_pay, v_fk) using p_id loop
      perform public.reverse_entry_payment(p_type, r.id, coalesce(nullif(trim(p_reason), ''), 'Estorno por exclusão confirmada pelo administrador'));
    end loop;
    execute format('update public.%I set status = ''CANCELLED'' where id = $1 and status <> ''CANCELLED''', v_tbl) using p_id;
    insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
      values (p_org, p_type, p_id, 'CANCELLED', jsonb_build_object('via', 'deletion_execute'), coalesce(nullif(trim(p_reason), ''), 'Cancelamento por exclusão confirmada pelo administrador'));
  else
    execute format('delete from public.%I where %I = $1 and organization_id = $2', v_pay, v_fk) using p_id, p_org;
    if p_type = 'REVENUE' then delete from public.receivable_category_splits where receivable_id = p_id and organization_id = p_org; end if;
    execute format('delete from public.%I where id = $1 and organization_id = $2', v_tbl) using p_id, p_org;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'QARVON_NOT_FOUND'; end if;
    insert into public.financial_entry_audit (organization_id, entry_type, entry_id, action, changes, reason)
      values (p_org, p_type, p_id, 'DELETED', jsonb_build_object('amount', v_row->'amount', 'status', v_row->'status', 'competence_date', v_row->'competence_date'),
        coalesce(nullif(trim(p_reason), ''), 'Exclusão confirmada pelo administrador'));
  end if;
end $$;

create or replace function public._del_ex_appointment(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.public_booking_events where organization_id = p_org and booking_id in (select id from public.public_bookings where appointment_id = p_id);
  delete from public.public_bookings where appointment_id = p_id and organization_id = p_org;
  update public.public_booking_links set appointment_id = null where appointment_id = p_id and organization_id = p_org;
  delete from public.appointment_attendees where appointment_id = p_id and organization_id = p_org;
  delete from public.appointment_action_tokens where appointment_id = p_id and organization_id = p_org;
  delete from public.production_task_recordings where appointment_id = p_id and organization_id = p_org;
  update public.appointments set rescheduled_from_appointment_id = null where rescheduled_from_appointment_id = p_id and organization_id = p_org;
  delete from public.appointments where id = p_id and organization_id = p_org;
end $$;

create or replace function public._del_ex_ad_account(p_id uuid, p_org uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.optimization_logs where organization_id = p_org and campaign_id in (select id from public.campaigns where ad_account_id = p_id);
  delete from public.performance_campaign_links where organization_id = p_org and campaign_id in (select id from public.campaigns where ad_account_id = p_id);
  delete from public.ads where ad_account_id = p_id and organization_id = p_org;
  delete from public.ad_sets where ad_account_id = p_id and organization_id = p_org;
  delete from public.campaigns where ad_account_id = p_id and organization_id = p_org;
  delete from public.ad_metrics_daily where ad_account_id = p_id and organization_id = p_org;
  delete from public.sync_log where ad_account_id = p_id and organization_id = p_org;
  delete from public.budget_period_accounts where ad_account_id = p_id and organization_id = p_org;
  update public.performance_profiles set ad_account_id = null where ad_account_id = p_id and organization_id = p_org;
  update public.report_templates set ad_account_id = null where ad_account_id = p_id and organization_id = p_org;
  delete from public.ad_accounts where id = p_id and organization_id = p_org; -- ad_budget_* saem por FK (já definida como ON DELETE CASCADE)
end $$;

-- ---------------------------------------------------------------- execução pública
create or replace function public.deletion_execute(p_entity text, p_id uuid, p_fingerprint text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.current_profile_organization_id(); j jsonb; v_mode text; v_reason text := nullif(left(trim(coalesce(p_reason, '')), 500), '');
begin
  if v_org is null or public.current_profile_role() is distinct from 'ADMIN' then raise exception 'QARVON_FORBIDDEN' using errcode = '42501'; end if;
  j := public._del_preview(p_entity, p_id, v_org);
  if j is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if j ? 'blocked' then raise exception 'QARVON_BLOCKED'; end if;
  if p_fingerprint is distinct from j->>'fingerprint' then raise exception 'QARVON_PREVIEW_CHANGED'; end if; -- o impacto mudou desde a prévia: nova confirmação
  v_mode := coalesce(j->>'mode', 'DELETE');
  case p_entity
    when 'lead' then perform public._del_ex_lead(p_id, v_org);
    when 'form' then perform public._del_ex_form(p_id, v_org);
    when 'client' then perform public._del_ex_client(p_id, v_org);
    when 'receivable' then perform public._del_ex_entry('REVENUE', p_id, v_org, v_mode, v_reason);
    when 'payable' then perform public._del_ex_entry('EXPENSE', p_id, v_org, v_mode, v_reason);
    when 'appointment' then perform public._del_ex_appointment(p_id, v_org);
    when 'contract' then perform public._del_ex_contract(p_id, v_org);
    when 'client_service' then
      delete from public.client_service_events where client_service_id = p_id and organization_id = v_org;
      delete from public.contract_services where client_service_id = p_id and organization_id = v_org;
      delete from public.client_services where id = p_id and organization_id = v_org;
    when 'production_task' then perform public._del_ex_production_task(p_id, v_org);
    when 'ad_account' then perform public._del_ex_ad_account(p_id, v_org);
    when 'amendment' then delete from public.contract_amendments where id = p_id and organization_id = v_org and applied_at is null;
    when 'proposal' then
      update public.contracts set proposal_id = null where proposal_id = p_id and organization_id = v_org;
      delete from public.proposal_items where proposal_id = p_id and organization_id = v_org;
      delete from public.proposals where id = p_id and organization_id = v_org;
    else raise exception 'QARVON_INVALID_INPUT';
  end case;
  insert into public.deletion_audit (organization_id, entity_type, entity_id, mode, reason, impact)
    values (v_org, p_entity, p_id, v_mode, v_reason, jsonb_build_object('delete', j->'delete', 'unlink', j->'unlink', 'preserve', j->'preserve'));
  return jsonb_build_object('status', 'success', 'mode', v_mode);
end $$;

-- Falha de integração externa (ex.: Google Calendar): registrada para auditoria e retentativa; nada é excluído.
create or replace function public.deletion_record_failure(p_entity text, p_id uuid, p_detail text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.current_profile_organization_id();
begin
  if v_org is null or public.current_profile_role() is distinct from 'ADMIN' then raise exception 'QARVON_FORBIDDEN' using errcode = '42501'; end if;
  if public._del_preview(p_entity, p_id, v_org) is null then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.deletion_audit (organization_id, entity_type, entity_id, status, impact)
    values (v_org, p_entity, p_id, 'EXTERNAL_FAILED', jsonb_build_object('detail', left(coalesce(p_detail, ''), 200)));
end $$;

revoke all on function public._del_n(text, text, uuid, uuid, text), public._del_item(text, text, bigint, numeric), public._del_list(jsonb[]),
  public._del_pv_lead(uuid, uuid), public._del_pv_form(uuid, uuid), public._del_pv_client(uuid, uuid), public._del_pv_entry(text, uuid, uuid),
  public._del_pv_appointment(uuid, uuid), public._del_pv_contract(uuid, uuid), public._del_pv_client_service(uuid, uuid),
  public._del_pv_production_task(uuid, uuid), public._del_pv_ad_account(uuid, uuid), public._del_pv_amendment(uuid, uuid), public._del_pv_proposal(uuid, uuid),
  public._del_preview(text, uuid, uuid),
  public._del_ex_lead(uuid, uuid), public._del_ex_form(uuid, uuid), public._del_ex_client(uuid, uuid), public._del_ex_contract(uuid, uuid),
  public._del_ex_production_task(uuid, uuid), public._del_ex_entry(text, uuid, uuid, text, text), public._del_ex_appointment(uuid, uuid), public._del_ex_ad_account(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.deletion_preview(text, uuid), public.deletion_execute(text, uuid, text, text), public.deletion_record_failure(text, uuid, text) from public, anon;
grant execute on function public.deletion_preview(text, uuid), public.deletion_execute(text, uuid, text, text), public.deletion_record_failure(text, uuid, text) to authenticated;
-- Pós-validação: select has_table_privilege('authenticated','public.leads','delete');  -- false (sem DELETE direto)
