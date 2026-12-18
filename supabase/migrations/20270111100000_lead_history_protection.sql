-- Proteção do histórico comercial: ninguém exclui diretamente (via API) histórico de etapas,
-- atividades, submissões, atribuição, negócios (WON/LOST) ou eventos de conversão. A exclusão
-- de um lead passa a ser um único fluxo autorizado e auditado (delete_lead_permanently):
-- só ADMIN, só sem negócio/proposta/compromisso/agendamento/sessão de formulário/calculadora,
-- com motivo obrigatório e registro em lead_deletion_audit (sem dados pessoais: só ids e contagens).
-- Pré-validação: select to_regclass('public.lead_deletion_audit');  -- nulo
-- Recuperação: supabase/maintenance/rollback_20270111100000.sql (restaura os grants/policies de DELETE).
do $$ begin
  if to_regclass('public.lead_deletion_audit') is not null then raise exception 'lead_deletion_audit já existe.'; end if;
end $$;

create table public.lead_deletion_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lead_id uuid not null,                 -- sem FK: o lead deixa de existir
  deleted_by uuid default auth.uid(),
  reason text not null check (length(trim(reason)) between 3 and 500),
  purged jsonb not null default '{}'::jsonb,   -- contagens por tabela
  created_at timestamptz not null default now()
);
alter table public.lead_deletion_audit enable row level security;
revoke all on public.lead_deletion_audit from anon, authenticated;
grant select on public.lead_deletion_audit to authenticated;
grant all on public.lead_deletion_audit to service_role;
create policy lead_deletion_audit_select on public.lead_deletion_audit for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() = 'ADMIN');

-- 1) Sem DELETE direto no histórico comercial nem em leads (a policy deixa de ser alcançável).
revoke delete on public.lead_stage_history, public.lead_activities, public.lead_submissions, public.lead_attribution,
  public.deals, public.conversion_events, public.leads from authenticated, anon;

-- 2) Bloqueios (inclui sessões de formulário/calculadora/simulações/eventos Meta, que também referenciam o lead).
create or replace function public.get_lead_deletion_blockers(p_lead_id uuid)
returns table(reason text, blocking_count bigint) language sql stable set search_path = '' as $$
  select 'deals', count(*) from public.deals where lead_id = p_lead_id
  union all select 'proposals', count(*) from public.proposals where lead_id = p_lead_id
  union all select 'appointments', count(*) from public.appointments where lead_id = p_lead_id
  union all select 'public_booking_links', count(*) from public.public_booking_links where lead_id = p_lead_id
  union all select 'form_sessions', count(*) from public.form_sessions where lead_id = p_lead_id
  union all select 'calc_sessions', count(*) from public.calc_sessions where lead_id = p_lead_id
  union all select 'growth_simulations', count(*) from public.growth_simulations where lead_id = p_lead_id
  union all select 'form_meta_events', count(*) from public.form_meta_events where lead_id = p_lead_id
$$;

-- 3) Único fluxo de exclusão: remove o histórico PRÓPRIO do lead e o lead, com auditoria.
create or replace function public.delete_lead_permanently(p_lead_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare l public.leads; n_hist int; n_act int; n_attr int; n_sub int;
begin
  if public.current_profile_role() is distinct from 'ADMIN' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'QARVON_REASON_REQUIRED'; end if;
  select * into l from public.leads where id = p_lead_id and organization_id = public.current_profile_organization_id() for update;
  if l.id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  if exists (select 1 from public.get_lead_deletion_blockers(p_lead_id) b where b.blocking_count > 0) then raise exception 'QARVON_HAS_DEPENDENCIES'; end if;

  delete from public.lead_attribution where submission_id in (select id from public.lead_submissions where lead_id = p_lead_id); get diagnostics n_attr = row_count;
  delete from public.lead_submissions where lead_id = p_lead_id; get diagnostics n_sub = row_count;
  delete from public.lead_activities where lead_id = p_lead_id; get diagnostics n_act = row_count;
  delete from public.lead_stage_history where lead_id = p_lead_id; get diagnostics n_hist = row_count;
  delete from public.leads where id = p_lead_id;
  insert into public.lead_deletion_audit (organization_id, lead_id, reason, purged)
    values (l.organization_id, p_lead_id, trim(p_reason), jsonb_build_object('stage_history', n_hist, 'activities', n_act, 'submissions', n_sub, 'attribution', n_attr));
end $$;
revoke all on function public.delete_lead_permanently(uuid, text) from public, anon;
grant execute on function public.delete_lead_permanently(uuid, text) to authenticated;
-- Pós-validação: select has_table_privilege('authenticated','public.lead_stage_history','delete');  -- false
