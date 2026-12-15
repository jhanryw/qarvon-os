-- Reverte B4. Apaga consentimentos registrados (exporte antes) e os campos de comparecimento/bloqueio.
drop function if exists public.get_session_booking_target(text, text), public.forms_question_funnel(uuid, date, date, int), public.forms_acquisition(date, date, uuid, uuid, text, text, text, text, text, text, text, int),
  public.set_appointment_attendance(uuid, text), public.set_lead_contact_block(uuid, boolean, text),
  public.record_form_consent(uuid, text, text, boolean), public.set_form_dimensions(uuid, text, text, text);
drop table if exists public.form_consents;
alter table public.appointments drop column if exists attendance, drop column if exists attendance_marked_at, drop column if exists attendance_marked_by;
alter table public.leads drop column if exists contact_blocked_at, drop column if exists contact_block_reason, drop column if exists contact_blocked_by;
alter table public.public_forms drop column if exists macro_niche, drop column if exists sub_niche, drop column if exists specialty_question_id;
