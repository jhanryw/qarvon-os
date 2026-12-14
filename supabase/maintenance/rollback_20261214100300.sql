-- Reverte 20261214100300. Perde a classificação e o histórico: exporte antes
-- se houver contas internas. Executar o rollback do código junto.
begin;
do $$
declare t text;
begin
  foreach t in array array['contracts','receivables','client_services','deals'] loop
    execute format('drop trigger if exists reject_internal_client on public.%I', t);
  end loop;
end $$;
drop trigger if exists audit_client_classification on public.clients;
drop trigger if exists record_client_classification on public.clients;
drop function if exists public.reject_internal_client();
drop function if exists public.audit_client_classification();
drop function if exists public.record_client_classification();
drop table if exists public.client_classification_history;
alter table public.clients drop column if exists is_internal;
commit;
