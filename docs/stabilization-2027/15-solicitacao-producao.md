# Solicitação única de produção (somente leitura, exceto onde indicado)

## A. SQL (read-only) — rodar e devolver o JSON
1. `supabase/maintenance/13_diagnostico_forms_submissao.sql` (já rodado; reexecutar após o item C).
2. Extra, uma consulta:
```sql
select 'sessoes_total' k, count(*)::text v from public.form_sessions
union all select 'ingest_failures_30d', count(*)::text from public.form_ingest_failures where created_at > now() - interval '30 days'
union all select 'forms_publicados', string_agg(slug||'@'||status, ', ') from public.public_forms
union all select 'versao_vs_config', string_agg(v.label||' / '||coalesce(v.config->>'version','(sem version)'), ', ') from public.public_form_versions v
union all select 'leads_origem_forms_7d', count(*)::text from public.leads where created_at > now() - interval '7 days';
```
3. Após aplicar a migration 20270110: `supabase/maintenance/12_validacao_20270110_agendamento.sql`.

## B. Logs do EasyPanel (app Qarvon OS), janela do teste da Porcelanato
- Linhas `POST /api/forms/progress` (status 200/404/503/429) e a mensagem `persistência de formulário falhou`.
- Qualquer erro de `createAdminClient`/`SUPABASE_SERVICE_ROLE_KEY`/`get_published_form`.
- Confirmar o commit/imagem em execução (deve conter `lib/public-forms/sink.ts`).
- Para dashboard/clientes/contratos/financeiro/tráfego/produção/cockpit: erros 5xx e timeouts das páginas ao abri-las (item D).

## C. Ações
1. Abrir `https://form.qarvon.com/f/porcelanato` num navegador novo, responder até o fim; anotar o horário. Em seguida rodar o SQL 13 com o novo `session_id` (localStorage do navegador, chave de sessão do form) — se a sessão existir, a persistência está ok e o problema era do deploy anterior.
2. Antes: autorizar o push, aplicar a migration 20270110 e reconectar o Google (ver doc 14).

## D. Páginas para abrir (anotar erro/tempo > 5 s)
Dashboard, Clientes, Contratos, Financeiro (Lançamentos), Comercial (Kanban), Tráfego, Produção, Agenda (+ Tipos, Agendamentos), Configurações, Cockpit; repetir no celular.

## E. Retornar
JSON das consultas A, trechos de log B, lista das páginas D com erro/lentidão (URL + mensagem), e resultado do passo C.1.

Recuperação da submissão original: o servidor não tem registro dela (sessão inexistente). Só o navegador do visitante guarda a fila (`localStorage`); reenviar é idempotente (`session_key` único + `event_id/content_hash`, lead único por sessão), então não duplica. Se o visitante for o próprio dono, reabrir o formulário no mesmo navegador reenvia a fila automaticamente.
