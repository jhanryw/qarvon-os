-- SOMENTE LEITURA. Uma linha por migration do lançamento: 'aplicada' ou 'PENDENTE'.
-- Para o detalhe das 20270116*, use 16_diagnostico_migrations_20270116.sql.
select m.ordem, m.migration, case when m.ok then 'aplicada' else 'PENDENTE' end as situacao
from (values
  (1, '20270116100000_meta_sync_resumable', exists (select 1 from information_schema.columns where table_schema='public' and table_name='sync_log' and column_name='lease_token')),
  (2, '20270116100100_push_commercial_outbox', to_regclass('public.notification_outbox') is not null),
  (3, '20270116100200_booking_public_identity', exists (select 1 from information_schema.columns where table_schema='public' and table_name='booking_types' and column_name='public_host_name')),
  (4, '20270116100300_push_lead_return_and_erasure', exists (select 1 from pg_trigger where tgname='leads_erase_notifications')),
  (5, '20270117100000_commercial_records', to_regclass('public.commercial_records') is not null
       and to_regprocedure('public.save_commercial_record(uuid,text,jsonb,text)') is not null)
) m(ordem, migration, ok)
order by m.ordem;
