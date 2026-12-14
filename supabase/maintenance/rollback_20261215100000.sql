-- Reverte 20261215100000. APAGA as metas cadastradas: exporte antes.
begin;
drop function if exists public.cockpit_job_status();
drop table if exists public.executive_goals;
commit;
