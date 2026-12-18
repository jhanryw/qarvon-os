-- SOMENTE LEITURA. Diagnóstico de uma submissão de formulário (caso Porcelanato).
-- Troque o session_id abaixo se quiser investigar outra sessão. Resultado: uma linha por achado (seção, detalhe).
-- Nada aqui altera dados. Contém dados pessoais do visitante: não compartilhe fora do time.
with p as (select 'ef92f44f-588d-49e7-9a75-26a5f1a3dbf6'::text as sid, 'porcelanato'::text as slug),
s as (select fs.* from public.form_sessions fs, p where fs.session_key = p.sid),
rows_ as (
  -- 1. o formulário e a versão publicada existem com esse slug?
  select 10 ord, '1.formulário (slug)' sec, to_jsonb(x) det from (select f.id, f.organization_id, f.slug, f.status, f.name from public.public_forms f, p where f.slug = p.slug) x
  union all select 11, '1.versões do formulário', to_jsonb(x) from (select v.id, v.version_number, v.label, v.status, v.published_at, v.config->'scheduling' as scheduling, v.config->'tracking'->>'metaPixelId' as pixel from public.public_form_versions v join public.public_forms f on f.id = v.form_id, p where f.slug = p.slug order by v.version_number) x
  -- 2. a sessão foi gravada? em qual organização/versão/status?
  union all select 20, '2.sessão (existe? status, concluída?)', to_jsonb(x) from (select id, organization_id, form_id, form_version_id, qualification_status, disqualification_reason, current_step_index, completed_at, started_at, last_activity_at, contact_name, contact_whatsapp, lead_id, crm_status, calendar_redirect_at, attribution_first, attribution_last from s) x
  union all select 21, '2.respostas gravadas (chaves)', to_jsonb(x) from (select answers from s) x
  union all select 22, '2.sessão NÃO encontrada', jsonb_build_object('mensagem', 'nenhuma sessão com esse session_key: a persistência não chegou ao banco (ver form_ingest_failures abaixo e logs do EasyPanel)') where not exists (select 1 from s)
  -- 3. eventos recebidos
  union all select 30, '3.eventos da sessão', to_jsonb(x) from (select e.event_type, e.qualification_status, e.client_qualification_status, e.status_mismatch, e.applied, e.step_index, e.received_at from public.form_events e join s on s.id = e.session_id order by e.received_at) x
  union all select 31, '3.falhas de ingestão (últimas 20 do slug)', to_jsonb(x) from (select i.* from public.form_ingest_failures i, p where i.form_slug = p.slug order by i.created_at desc limit 20) x
  -- 4. quem consegue ver na página Respostas? (RLS: mesma organização e papel ADMIN/SALES)
  union all select 40, '4.usuários da organização da sessão (papel/ativo)', to_jsonb(x) from (select pr.id, pr.name, pr.role, pr.active from public.profiles pr join s on s.organization_id = pr.organization_id order by pr.role, pr.name) x
  union all select 41, '4.organização dos formulários x organização dos usuários', to_jsonb(x) from (select (select array_agg(distinct organization_id) from public.public_forms) forms_orgs, (select array_agg(distinct organization_id) from public.profiles) profile_orgs) x
  union all select 42, '4.policies de form_sessions', to_jsonb(x) from (select policyname, cmd, roles, qual from pg_policies where schemaname = 'public' and tablename = 'form_sessions') x
  union all select 43, '4.privilégios (authenticated SELECT em form_sessions / form_catalog)', jsonb_build_object('form_sessions', has_table_privilege('authenticated', 'public.form_sessions', 'select'), 'form_catalog', has_table_privilege('authenticated', 'public.form_catalog', 'select'))
  -- 5. lead/CRM, Meta e agendamento
  union all select 50, '5.lead relacionado', to_jsonb(x) from (select l.id, l.name, l.stage_id, l.created_at, l.last_intake_at from public.leads l join s on s.lead_id = l.id) x
  union all select 51, '5.marcos Meta (form_meta_events)', to_jsonb(x) from (select m.milestone, m.status, m.attempts, m.last_error, m.created_at from public.form_meta_events m join s on s.lead_id = m.lead_id) x
  union all select 52, '5.agendamento nativo instalado? (migration 20270110)', jsonb_build_object('booking_types', to_regclass('public.booking_types') is not null, 'public_bookings', to_regclass('public.public_bookings') is not null)
  -- 6. volume recente por formulário/status (a página Respostas lista form_sessions)
  union all select 60, '6.sessões dos últimos 7 dias por status', to_jsonb(x) from (select f.slug, fs.qualification_status, count(*) n, max(fs.last_activity_at) ultima from public.form_sessions fs join public.public_forms f on f.id = fs.form_id where fs.started_at > now() - interval '7 days' group by 1, 2 order by 1, 2) x
)
select sec as secao, det as detalhe from rows_ order by ord;
