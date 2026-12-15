-- Reverte A1. A trilha financial_entry_audit é descartada: exporte antes, se necessário.
drop function if exists public.remove_financial_entry(text, uuid, text, text);
drop function if exists public.reverse_entry_payment(text, uuid, text);
drop function if exists public.correct_entry_payment(text, uuid, uuid, date, text);
drop function if exists public.update_financial_entry(text, uuid, jsonb, text);
drop function if exists public.finance_entry_admin();
drop table if exists public.financial_entry_audit;
