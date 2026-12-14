-- Reverte 20261214100400 (apaga o histórico de execuções). Reverter o código antes.
begin;
drop function if exists public.record_meta_marketing_alerts_system(uuid, uuid, jsonb, text[]);
drop table if exists public.job_runs;
grant execute on function public.record_meta_marketing_alerts(uuid, jsonb) to authenticated;
commit;
