# Spec 04 — Produção (Fase 3)

Status: requisitos registrados. Não implementado nesta sessão.

Cada cliente de social media tem seu próprio Kanban. Fluxo inicial
sugerido: Planejamento → Roteirização → Aguardando captação → Produção e
edição → Aprovação via WhatsApp → Agendado → Publicado.

Kanban e calendário editorial usam os mesmos registros de
tarefa/conteúdo. Tarefa: cliente, responsável, título, descrição,
roteiro, tipo de conteúdo, status, prioridade, prazo de produção, data de
captação, data de publicação, links do Google Drive, comentários,
recorrência.

Reaproveitar a implementação de `@dnd-kit` já usada no CRM quando
tecnicamente adequado. Sem aprovação externa de conteúdo (aprovação é via
WhatsApp manual). Mídia nunca no Supabase — Google Drive, só link
(`docs/ARCHITECTURE.md` §18.1).

Recorrências previstas: conferência de anúncios, relatórios semanais,
planejamento editorial, roteiros, captações, reuniões de alinhamento,
revisões estratégicas.
