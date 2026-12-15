# B3 — Gerenciador, editor e central de respostas

Migration `20261223100000_form_manager.sql` (+ `supabase/maintenance/rollback_20261223100000.sql`), testes `supabase/tests/database/form_manager.sql` (22) e `lib/public-forms/manager.test.ts`.

- **Menu Forms** (`/forms`): ADMIN lista/cria/edita/duplica/arquiva/restaura/publica/despublica/copia link/importa; SALES vê só **Respostas** (`/forms/respostas`). `/configuracoes/formularios` redireciona.
- **Modelo**: o mesmo `FormConfig` JSONB. Rascunho = versão `DRAFT` (uma por formulário); publicar = rascunho vira `v<N>` imutável (config.version = rótulo) e a anterior vira `SUPERSEDED`. Rollback = "restaurar no rascunho" + publicar (gera nova versão; histórico intacto). Sessões continuam na versão fixada (`resolve_form_version`). Versões nunca são apagadas (sem DELETE).
- **Publicação**: `validateForPublish` (schema + ids únicos, 1 WhatsApp/1 Instagram com ids `whatsapp`/`instagram`, `name` ≤ 80, motivos, redirecionamento https em host autorizado — `PUBLIC_FORMS_REDIRECT_HOSTS` + defaults) e hash esperado contra publicar algo diferente do validado. Slug travado após a 1ª publicação; único globalmente.
- **Contrato**: perguntas novas de texto/escolha viajam em `answers.custom` (opcional, retrocompatível); o servidor recalcula qualificação com a versão da sessão.
- **Preview**: `/forms-preview/[id]` (fora do layout do OS, exige sessão + `forms.manage`; 404 no host público). Usa a mesma máquina e telas; sem storage, rede, Pixel, lead nem redirecionamento (simulado).
- **Respostas**: filtros por formulário, versão, período, status (anônimo/identificado/incompleto/qualificado/desqualificado), origem, motivo e nome. Encaminhamento manual ao CRM (`forward_session_to_crm`, ADMIN/SALES) reutiliza o mesmo núcleo do automático (`_link_form_session_to_lead`); nunca move etapa de lead existente.
- **Agendamento**: `scheduling.mode` = `none` | `external` (URL autorizada) | `native`. Ausente = comportamento legado (Cal.com padrão). `native` fica registrado mas **ainda não** liga ao módulo `/agendar` (exige lead/token); sem botão externo nesse modo.

## Limitações
Obrigatoriedade e imagens de capa não existem no motor (todas obrigatórias; sem imagens). Agendamento nativo não conectado; reunião confirmada não associa a sessão. "Nicho" filtra por formulário. Páginas administrativas e o preview não foram exercitados em navegador (exigem login Supabase; regra do projeto proíbe credenciais reais locais). Matriz visual dos 3 formulários (qualificado/desqualificado, mobile/desktop) **não concluída**: o script de automação foi negado pela ferramenta e não foi contornado. Slug e config não têm RLS de escrita direta (só RPC ADMIN).
