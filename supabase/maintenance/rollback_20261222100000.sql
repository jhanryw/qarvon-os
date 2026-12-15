-- Reverte B2. Apaga sessões e eventos de formulários (exporte antes, se necessário). Leads criados permanecem.
drop function if exists public.ingest_form_event(uuid, text, jsonb);
drop function if exists public.record_form_ingest_failure(text, text);
drop function if exists public.resolve_form_version(text, text, text);
drop function if exists public.get_published_form(text);
drop function if exists public.import_public_form(uuid, jsonb);
drop view if exists public.form_catalog;
drop table if exists public.form_ingest_failures, public.form_events, public.form_sessions;
alter table public.public_forms drop constraint if exists public_forms_published_version_fk;
drop table if exists public.public_form_versions, public.public_forms;
drop function if exists public.guard_form_version_immutable();
