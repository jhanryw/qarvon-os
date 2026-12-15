-- B4: dimensões de nicho, analytics de aquisição, preferências de contato,
-- comparecimento de reuniões e bloqueio de contato. Só leitura agregada de
-- tráfego/CRM/contratos existentes; nenhuma fórmula financeira nova.
alter table public.public_forms
  add column macro_niche text, add column sub_niche text, add column specialty_question_id text;
alter table public.leads
  add column contact_blocked_at timestamptz, add column contact_block_reason text, add column contact_blocked_by uuid;
alter table public.appointments
  add column attendance text not null default 'PENDING' check (attendance in ('PENDING','ATTENDED','NO_SHOW')),
  add column attendance_marked_at timestamptz, add column attendance_marked_by uuid;

create table public.form_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  session_id uuid not null,
  purpose text not null check (purpose in ('REQUEST_FOLLOWUP','PROMOTIONAL')),
  granted boolean not null,
  notice_version text not null check (length(notice_version) between 1 and 40),
  origin text not null default 'FORM',
  recorded_at timestamptz not null default now(),
  constraint form_consents_session_purpose unique (session_id, purpose),
  foreign key (session_id, organization_id) references public.form_sessions (id, organization_id)
);
alter table public.form_consents enable row level security;
revoke all on public.form_consents from anon, authenticated;
grant select on public.form_consents to authenticated;
create policy form_consents_crm_read on public.form_consents for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));

create or replace function public.set_form_dimensions(p_form_id uuid, p_macro text, p_sub text, p_specialty_question_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin();
begin
  update public.public_forms set macro_niche = nullif(trim(p_macro), ''), sub_niche = nullif(trim(p_sub), ''),
    specialty_question_id = nullif(trim(p_specialty_question_id), ''), updated_at = now()
  where id = p_form_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

create or replace function public.record_form_consent(p_version_id uuid, p_session_key text, p_notice_version text, p_promotional boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_s public.form_sessions;
begin
  select s.* into v_s from public.form_sessions s
    join public.public_form_versions v on v.form_id = s.form_id
    where v.id = p_version_id and s.session_key = p_session_key and s.form_version_id = p_version_id;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  insert into public.form_consents (organization_id, session_id, purpose, granted, notice_version)
    values (v_s.organization_id, v_s.id, 'REQUEST_FOLLOWUP', true, p_notice_version),
           (v_s.organization_id, v_s.id, 'PROMOTIONAL', coalesce(p_promotional, false), p_notice_version)
    on conflict (session_id, purpose) do update set granted = excluded.granted, notice_version = excluded.notice_version, recorded_at = now();
end $$;

create or replace function public.set_lead_contact_block(p_lead_id uuid, p_blocked boolean, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.current_profile_role() not in ('ADMIN','SALES') then raise exception 'QARVON_FORBIDDEN'; end if;
  update public.leads set contact_blocked_at = case when p_blocked then now() end,
    contact_block_reason = case when p_blocked then nullif(left(trim(coalesce(p_reason, '')), 300), '') end,
    contact_blocked_by = case when p_blocked then auth.uid() end
  where id = p_lead_id and organization_id = public.current_profile_organization_id();
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;

create or replace function public.set_appointment_attendance(p_appointment_id uuid, p_attendance text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_a public.appointments;
begin
  if public.current_profile_role() not in ('ADMIN','SALES') or p_attendance not in ('PENDING','ATTENDED','NO_SHOW') then raise exception 'QARVON_FORBIDDEN'; end if;
  select * into v_a from public.appointments where id = p_appointment_id and organization_id = public.current_profile_organization_id() for update;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  if v_a.status <> 'CONFIRMED' or (p_attendance <> 'PENDING' and v_a.starts_at > now()) then raise exception 'QARVON_INVALID_INPUT'; end if;
  update public.appointments set attendance = p_attendance,
    attendance_marked_at = case when p_attendance = 'PENDING' then null else now() end,
    attendance_marked_by = case when p_attendance = 'PENDING' then null else auth.uid() end
  where id = v_a.id;
end $$;

-- Funil de aquisição por coorte de sessões (started_at no período). Contagens
-- distintas por lead; gasto só por campanha/conjunto/anúncio vinculados por nome
-- (utm_campaign / utm_term / utm_content) ou id Meta; nunca estimado.
create or replace function public.forms_acquisition(
  p_from date, p_to date, p_form uuid, p_version uuid, p_macro text, p_sub text,
  p_source text, p_campaign text, p_adset text, p_ad text, p_group text, p_inactivity_hours int default 24)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_cut timestamptz := now() - make_interval(hours => greatest(p_inactivity_hours, 1)); v_out jsonb;
begin
  if p_group not in ('total','form','version','macro','sub','specialty','campaign','adset','ad','source') then raise exception 'QARVON_INVALID_INPUT'; end if;
  with s as (
    select fs.*, f.macro_niche, f.sub_niche,
      fs.attribution_first->>'utm_source' src, fs.attribution_first->>'utm_campaign' camp,
      fs.attribution_first->>'utm_term' term, fs.attribution_first->>'utm_content' cont,
      case p_group when 'form' then f.id::text when 'version' then fs.form_version_id::text
        when 'macro' then coalesce(f.macro_niche, '(não informado)') when 'sub' then coalesce(f.sub_niche, '(não informado)')
        when 'specialty' then coalesce(fs.answers->>f.specialty_question_id, '(não informado)')
        when 'campaign' then coalesce(fs.attribution_first->>'utm_campaign', '(sem campanha)')
        when 'adset' then coalesce(fs.attribution_first->>'utm_term', '(sem conjunto)')
        when 'ad' then coalesce(fs.attribution_first->>'utm_content', '(sem anúncio)')
        when 'source' then coalesce(fs.attribution_first->>'utm_source', '(direto)') else 'total' end grp
    from public.form_sessions fs join public.public_forms f on f.id = fs.form_id
    where fs.organization_id = v_org and fs.started_at >= p_from and fs.started_at < (p_to + 1)
      and (p_form is null or fs.form_id = p_form) and (p_version is null or fs.form_version_id = p_version)
      and (p_macro is null or f.macro_niche = p_macro) and (p_sub is null or f.sub_niche = p_sub)
      and (p_source is null or fs.attribution_first->>'utm_source' = p_source)
      and (p_campaign is null or fs.attribution_first->>'utm_campaign' = p_campaign)
      and (p_adset is null or fs.attribution_first->>'utm_term' = p_adset)
      and (p_ad is null or fs.attribution_first->>'utm_content' = p_ad)
  ), sess as (
    select grp, count(*) sessions,
      count(*) filter (where contact_whatsapp is not null) identified,
      count(*) filter (where qualification_status <> 'pending') completed,
      count(*) filter (where qualification_status = 'pending' and contact_whatsapp is not null) incomplete_leads,
      count(*) filter (where qualification_status = 'qualified') qualified,
      count(*) filter (where qualification_status = 'disqualified') disqualified,
      count(*) filter (where qualification_status = 'pending' and last_activity_at < v_cut) abandoned,
      count(*) filter (where qualification_status = 'pending' and last_activity_at >= v_cut) in_progress,
      count(*) filter (where calendar_redirect_at is not null) schedule_clicks
    from s group by grp
  ), gl as (
    select grp, lead_id, min(started_at) since from s where lead_id is not null group by grp, lead_id
  ), crm as (
    select gl.grp, count(*) leads,
      count(*) filter (where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.status = 'CONFIRMED' and a.created_at >= gl.since)) scheduled,
      count(*) filter (where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.status = 'CONFIRMED' and a.attendance = 'ATTENDED' and a.created_at >= gl.since)) attended,
      count(*) filter (where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.status = 'CONFIRMED' and a.attendance = 'NO_SHOW' and a.created_at >= gl.since)) no_show,
      count(*) filter (where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.status = 'CANCELLED' and a.created_at >= gl.since)) cancelled,
      count(*) filter (where exists (select 1 from public.appointments a where a.organization_id = v_org and a.lead_id = gl.lead_id and a.rescheduled_from_appointment_id is not null and a.created_at >= gl.since)) rescheduled,
      count(*) filter (where exists (select 1 from public.proposals p where p.organization_id = v_org and p.lead_id = gl.lead_id and p.status <> 'DRAFT' and p.created_at >= gl.since)) proposals_sent
    from gl group by gl.grp
  ), won as (
    select gl.grp, count(distinct d.id) won, sum(d.mrr) mrr, sum(d.tcv) sold, count(d.tcv) sold_n,
      coalesce(jsonb_agg(distinct d.client_id) filter (where d.client_id is not null), '[]'::jsonb) clients
    from gl join public.deals d on d.organization_id = v_org and d.lead_id = gl.lead_id and d.closed_at >= gl.since group by gl.grp
  ), spend as (
    select g.grp, sum(m.spend) spend, count(distinct m.currency) currencies from (
      select distinct s.grp, c.id eid, 'CAMPAIGN' et from s join public.campaigns c on c.organization_id = v_org and (lower(c.name) = lower(s.camp) or c.meta_id = s.camp) where p_group in ('total','campaign')
      union select distinct s.grp, c.id, 'AD_SET' from s join public.ad_sets c on c.organization_id = v_org and (lower(c.name) = lower(s.term) or c.meta_id = s.term) where p_group = 'adset'
      union select distinct s.grp, c.id, 'AD' from s join public.ads c on c.organization_id = v_org and (lower(c.name) = lower(s.cont) or c.meta_id = s.cont) where p_group = 'ad'
    ) g join public.ad_metrics_daily m on m.organization_id = v_org and m.entity_type = g.et and m.entity_id = g.eid and m.date between p_from and p_to
    group by g.grp
  ), unmatched as (
    select grp, count(*) n from s where p_group in ('total','campaign') and camp is not null and not exists
      (select 1 from public.campaigns c where c.organization_id = v_org and (lower(c.name) = lower(s.camp) or c.meta_id = s.camp)) group by grp
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', sess.grp, 'sessions', sess.sessions, 'identified', sess.identified, 'completed', sess.completed,
      'incomplete_leads', sess.incomplete_leads, 'qualified', sess.qualified, 'disqualified', sess.disqualified,
      'abandoned', sess.abandoned, 'in_progress', sess.in_progress, 'schedule_clicks', sess.schedule_clicks,
      'leads', coalesce(crm.leads, 0), 'scheduled', coalesce(crm.scheduled, 0), 'attended', coalesce(crm.attended, 0),
      'no_show', coalesce(crm.no_show, 0), 'cancelled', coalesce(crm.cancelled, 0), 'rescheduled', coalesce(crm.rescheduled, 0),
      'proposals_sent', coalesce(crm.proposals_sent, 0), 'won', coalesce(won.won, 0), 'mrr', won.mrr, 'sold', won.sold, 'sold_n', coalesce(won.sold_n, 0),
      'clients', coalesce(won.clients, '[]'::jsonb),
      'spend', case when spend.currencies = 1 then spend.spend end, 'spend_mixed_currency', coalesce(spend.currencies, 0) > 1,
      'unmatched_campaign_sessions', coalesce(unmatched.n, 0)) order by sess.sessions desc, sess.grp), '[]'::jsonb) into v_out
  from sess left join crm using (grp) left join won using (grp) left join spend using (grp) left join unmatched using (grp);
  return v_out;
end $$;

-- Análise por pergunta de UMA versão (a config da versão define as perguntas).
create or replace function public.forms_question_funnel(p_version uuid, p_from date, p_to date, p_inactivity_hours int default 24)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._form_admin(); v_cut timestamptz := now() - make_interval(hours => greatest(p_inactivity_hours, 1));
  v_ver public.public_form_versions; v_out jsonb;
begin
  select * into v_ver from public.public_form_versions where id = p_version and organization_id = v_org and status <> 'DRAFT';
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
  with s as (
    select * from public.form_sessions where organization_id = v_org and form_version_id = p_version
      and started_at >= p_from and started_at < (p_to + 1)
  ), q as (
    select (o.ord - 1)::int idx, o.q->>'id' qid, o.q->>'question' qtext, o.q->>'type' qtype, o.q
    from jsonb_array_elements(v_ver.config->'questions') with ordinality o(q, ord)
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object('sessions', count(*), 'completed', count(*) filter (where qualification_status <> 'pending'),
        'qualified', count(*) filter (where qualification_status = 'qualified'), 'disqualified', count(*) filter (where qualification_status = 'disqualified'),
        'abandoned', count(*) filter (where qualification_status = 'pending' and last_activity_at < v_cut),
        'in_progress', count(*) filter (where qualification_status = 'pending' and last_activity_at >= v_cut)) from s),
    'reasons', coalesce((select jsonb_object_agg(r, n) from (select disqualification_reason r, count(*) n from s where qualification_status = 'disqualified' and disqualification_reason is not null group by 1) x), '{}'::jsonb),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('index', q.idx, 'id', q.qid, 'question', q.qtext, 'type', q.qtype,
        'reached', (select count(*) from s where s.current_step_index >= q.idx),
        'answered', (select count(*) from s where coalesce(s.answers->>q.qid, '') <> ''),
        'abandoned_here', (select count(*) from s where s.qualification_status = 'pending' and s.last_activity_at < v_cut and s.current_step_index = q.idx),
        'distribution', case when q.qtype = 'choice' then coalesce((select jsonb_object_agg(a, n) from (select s.answers->>q.qid a, count(*) n from s where coalesce(s.answers->>q.qid, '') <> '' group by 1) y), '{}'::jsonb) end
      ) order by q.idx) from q), '[]'::jsonb)) into v_out;
  return v_out;
end $$;

do $$
declare f text;
begin
  foreach f in array array['set_form_dimensions(uuid, text, text, text)','set_lead_contact_block(uuid, boolean, text)',
    'set_appointment_attendance(uuid, text)','forms_acquisition(date, date, uuid, uuid, text, text, text, text, text, text, text, int)',
    'forms_question_funnel(uuid, date, date, int)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke execute on function public.record_form_consent(uuid, text, text, boolean) from public, anon, authenticated;
  grant execute on function public.record_form_consent(uuid, text, text, boolean) to service_role;
end $$;

-- Agendamento nativo: devolve apenas o necessário para emitir o link do PRÓPRIO lead da
-- sessão (nunca de outro), e só se a sessão está qualificada na versão em que começou.
create or replace function public.get_session_booking_target(p_slug text, p_session_key text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('lead_id', s.lead_id, 'qualified', s.qualification_status = 'qualified',
    'mode', coalesce(v.config->'scheduling'->>'mode', 'external'))
  from public.form_sessions s
  join public.public_forms f on f.id = s.form_id and f.status = 'PUBLISHED'
  join public.public_form_versions v on v.id = s.form_version_id
  where f.slug = p_slug and s.session_key = p_session_key
$$;
revoke execute on function public.get_session_booking_target(text, text) from public, anon, authenticated;
grant execute on function public.get_session_booking_target(text, text) to service_role;
