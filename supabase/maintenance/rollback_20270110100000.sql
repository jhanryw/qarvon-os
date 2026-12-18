-- Recuperação da migration 20270110100000_native_booking.sql. APAGA reservas públicas, tipos e links de agendamento
-- (os compromissos em public.appointments e os leads permanecem). Só use se a migration precisar ser desfeita.
drop function if exists public.rate_limit_hit(text, int, int);
drop table if exists public.public_rate_limits;
drop function if exists public.forms_scheduling_funnel(date, date, uuid, uuid, text);
drop function if exists public.reschedule_booking_by_manage_token(text, timestamptz, timestamptz);
drop function if exists public.cancel_booking_by_manage_token(text, text);
drop function if exists public.get_booking_manage_context(text);
drop function if exists public.set_booking_sync(uuid, text, text, text, text);
drop function if exists public.create_public_booking(text, timestamptz, timestamptz, text, jsonb, text, jsonb, text);
drop function if exists public._booking_slot_ok(public.booking_types, timestamptz, timestamptz, uuid);
drop function if exists public.get_booking_session_context(text);
drop function if exists public.issue_booking_session_link(text, text, text, timestamptz);
drop function if exists public.get_booking_busy(uuid, timestamptz, timestamptz, uuid);
drop function if exists public.get_booking_type_public(text);
drop function if exists public.upsert_booking_type(uuid, jsonb, jsonb);
drop trigger if exists appointments_sync_booking on public.appointments;
drop function if exists public._sync_booking_with_appointment();
drop table if exists public.public_booking_events;
drop table if exists public.public_bookings;
drop table if exists public.booking_session_links;
drop table if exists public.booking_type_exceptions;
drop table if exists public.booking_types;
notify pgrst, 'reload schema';
