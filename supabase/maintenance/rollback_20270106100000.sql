drop function if exists public.change_client_service_amount(uuid, numeric, date, text);
drop function if exists public.end_client_service(uuid, date, text);
drop table if exists public.client_service_events;
