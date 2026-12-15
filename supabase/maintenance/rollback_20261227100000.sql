-- Reverte C3. APAGA sessões da calculadora pública, eventos, contatos capturados, relatórios e configuração (exporte antes).
-- Leads já criados no CRM permanecem (o vínculo calc_sessions.lead_id é removido com a tabela).
drop function if exists public.calc_analytics(date, date), public.save_growth_public_config(jsonb), public.calc_get_booking_target(text), public.calc_get_report_data(text),
  public.calc_capture_contact(text, jsonb, jsonb, text, timestamptz), public.calc_save_simulation(text, text, text, text, jsonb, jsonb, jsonb, jsonb, text),
  public.calc_record_event(text, text, jsonb), public.calc_start_session(text, jsonb), public.calc_get_public_config(), public._calc_session(text, boolean), public._calc_org(),
  public.set_growth_benchmark_public(uuid, boolean);
drop table if exists public.calc_events;
drop table if exists public.calc_sessions;
drop table if exists public.growth_public_config;
alter table public.growth_benchmarks drop constraint if exists growth_benchmarks_public_rules, drop column if exists public_approved, drop column if exists public_approved_at, drop column if exists public_approved_by;
create or replace function public.archive_growth_benchmark(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid;
begin
  update public.growth_benchmarks set archived_at = case when p_archived then now() else null end, updated_at = now() where id = p_id and organization_id = v_org;
  if not found then raise exception 'QARVON_NOT_FOUND'; end if;
end $$;
grant execute on function public.archive_growth_benchmark(uuid, boolean) to authenticated;
