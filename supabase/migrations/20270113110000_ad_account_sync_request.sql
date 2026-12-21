-- Atualização manual assíncrona do Tráfego: a solicitação é DURÁVEL (marcador na conta). O job meta-marketing-sync
-- (e o processamento imediato após a resposta) atende e limpa o marcador; nada depende da requisição HTTP.
-- Pré-validação: select column_name from information_schema.columns where table_name='ad_accounts' and column_name='sync_requested_at'; -- 0 linhas
-- Pós-validação: a mesma consulta retorna 1 linha. Recuperação: alter table public.ad_accounts drop column sync_requested_at;
alter table public.ad_accounts add column sync_requested_at timestamptz;
notify pgrst, 'reload schema';
