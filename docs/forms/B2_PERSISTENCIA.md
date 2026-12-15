# B2 — Configurações versionadas, sessões e CRM

Migration: `supabase/migrations/20261222100000_public_forms.sql` · Rollback: `supabase/maintenance/rollback_20261222100000.sql` · Testes: `supabase/tests/database/public_forms.sql` (27).

## Modelo
- `public_forms` (slug único global, estado DRAFT/PUBLISHED/ARCHIVED, `published_version_id`) → `public_form_versions` (config JSONB no formato `FormConfig`, hash, imutável depois de publicada; rascunho/rollback = trocar o ponteiro).
- `form_sessions` (versão fixada na 1ª interação, respostas validadas, qualificação, atribuição inicial e última, `calendar_redirect_at`, `lead_id`, `crm_status`) e `form_events` (dedupe por sessão+event_id+hash; `applied=false` = chegou fora de ordem).
- `form_ingest_failures`: só código de erro, sem dados pessoais.
- Todas com RLS: leitura por ADMIN (config) ou ADMIN/SALES (sessões/eventos), mesma organização. Nenhuma escrita direta; RPCs `SECURITY DEFINER` com EXECUTE só para `service_role`.

## Caminho do lead
Navegador → `POST /api/forms/progress` (payload/rate limit/20 KB) → sink Supabase: resolve a versão (da sessão, se já existir), **recalcula qualificação no servidor** com as regras da versão, saneia respostas/telefone, limita datas do cliente ao relógio do servidor → `ingest_form_event` (lock por sessão):
- anônimo/incompleto/desqualificado: só `form_sessions` (analytics), **sem lead**;
- qualificado com WhatsApp BR válido: reaproveita lead OPEN do mesmo telefone (`last_intake_at`, nunca muda etapa) ou cria lead via `_create_lead_with_pipeline_core` (origem "Formulário Qarvon"); uma sessão nunca cria 2 leads; sessões distintas da mesma pessoa ficam ligadas ao mesmo lead.
- Falha do banco → 503 + `Retry-After` (a fila do navegador reenvia); nunca `success:true` sem persistir. Formulário/versão indisponível → 404.
- Reenvio idêntico = no-op; resposta corrigida (hash novo) atualiza; evento mais antigo que o aplicado fica registrado sem regredir.

## Operação
- `/configuracoes/formularios` (ADMIN): lista e "Importar formulários do código" (idempotente; nunca sobrescreve versão existente de conteúdo diferente; organização = a do admin logado).
- Proxy: no host público consulta o Supabase (cache 30 s) para decidir `/<slug>` → `/f/<slug>`.
- Detalhe do lead (gaveta de edição): painel "Formulário de origem".

## Limites conhecidos
Telefones não-BR não criam lead (`SKIPPED_UNSUPPORTED_PHONE`, sessão fica registrada). Sem editor, sem analytics, sem agendamento real (`calendar_redirect` ≠ reunião). Rate limit em memória. Versão antiga + cliente já na nova config: o servidor usa a versão fixada da sessão.
