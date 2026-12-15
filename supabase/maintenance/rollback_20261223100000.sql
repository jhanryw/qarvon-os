-- Reverte B3 (não restaura o corpo anterior de ingest_form_event: reaplique a migration 20261222100000 para isso).
drop function if exists public.get_form_for_edit(uuid), public.duplicate_public_form(uuid, text, text), public.restore_form_version(uuid, uuid),
  public.set_form_state(uuid, text), public.publish_form_draft(uuid, text), public.save_form_draft(uuid, jsonb, text, text, uuid),
  public.create_public_form(text, text, jsonb), public.forward_session_to_crm(uuid);
drop index if exists public.public_form_versions_one_draft;
alter table public.form_sessions drop column if exists forwarded_by, drop column if exists forwarded_at;
alter table public.public_forms drop constraint if exists public_forms_source_same_org, drop column if exists default_lead_source_id;
-- _link_form_session_to_lead é referenciada pelo ingest novo: remova só depois de reaplicar o ingest do B2.
