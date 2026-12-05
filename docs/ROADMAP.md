# Qarvon OS — Roadmap

Substitui o roadmap anterior (CRM/Financeiro apenas) a partir da decisão
registrada em `docs/DECISIONS.md`. O desenvolvimento continua
incremental: não iniciar uma fase antes que a anterior esteja funcional.

Requisitos detalhados de cada fase estão em `docs/specs/`. Este documento
só define ordem e critério de conclusão.

---

# Fase 0 — Reestruturação

Spec: nenhuma (trabalho de documentação/fundação, não de produto).

Entregas:

- Auditoria (`docs/AUDIT.md`)
- Documentação atualizada (este conjunto de arquivos)
- Design system (`docs/DESIGN_SYSTEM.md`)
- Revisão de arquitetura

Critério: documentação reflete o escopo real, sem conflito com o código.

---

# Fase 1 — Fundação e clientes

Spec: `docs/specs/01-foundation.md`, `docs/specs/02-clients.md`.

Entregas:

- Auth (já implementado — preservado)
- Supabase independente (infraestrutura, fora do código da aplicação)
- Cadastro de clientes
- Serviços contratados
- Estrutura individual de cada cliente (visão geral + seções que já
  existem; demais seções como placeholder até o módulo correspondente
  existir)
- Navegação administrativa (sidebar reorganizada)

Critério: um cliente pode ser cadastrado com seus serviços e localizado
pela listagem; a página individual mostra dados reais.

---

# Fase 2 — Tráfego pago

Spec: `docs/specs/03-meta-marketing.md`.

Entregas:

- Modelagem (contas de anúncio, campanhas, conjuntos, anúncios, métricas
  diárias, histórico de sincronização, períodos de verba)
- Integração de leitura com a Meta Marketing API (bloqueada até existir
  app Meta for Developers configurado — ver pendências)
- Cálculo de verba/ritmo/projeção (funções puras, testáveis sem API real)
- Dashboard consolidado e individual
- Alertas, relatórios semanais, histórico de otimizações

Critério: dado um conjunto de métricas sincronizadas (reais ou simuladas),
o dashboard e os cálculos de verba produzem resultados corretos.

---

# Fase 3 — Produção

Spec: `docs/specs/04-production.md`. **Status: implementada e validada ao vivo.**

Entregas realizadas: Kanban operacional por cliente de social media,
tarefas, roteiros, arquivamento lógico, CRUD/reordenação de etapas,
visão consolidada e "Minhas tarefas", filtros server-side, calendário
editorial com movimentação de datas, agenda de gravações, recorrências,
indicadores e links do Google Drive (sem armazenamento de mídia no Supabase).

---

# Fase 4 — CRM

Spec: `docs/specs/05-crm.md`. **Status: implementada (núcleo validado ao vivo; intake do formulário aguarda destravamento externo de `SUPABASE_SERVICE_ROLE_KEY`).**

O CRM existente foi preservado e evoluído:

- Integração do formulário próprio (`form.qarvon.com`) via endpoint de intake `POST /api/integrations/leads` (progresso, desqualificação e submissão completa)
- Histórico de interações (`lead_activities`), propostas (`proposals`/`proposal_items`) e dashboard comercial (`/crm/dashboard`)
- Conversão de lead fechado (`WON`) em cliente com seleção de serviços contratados, sem duplicar registro
- Reativação de leads perdidos (`reactivate_lead`) e preservação do histórico comercial (`lead_stage_history`, imutável)

---

# Fase 5 — Agenda

Spec: `docs/specs/06-scheduling.md`. **Status: implementada (agenda interna validada ao vivo; agenda pública e Google Calendar/Meet aguardando configuração externa).**

Entregas realizadas: agenda interna integrando compromissos e overlay de
gravações/prazos de produção, disponibilidade comercial configurável,
fluxo OAuth2 para Google Calendar/Google Meet, agenda pública com
confirmação/cancelamento/reagendamento por link, e camada de e-mail
transacional pronta para Resend (fallback em log enquanto não contratado).

---

# Fase 6 — Contratos

Spec: `docs/specs/07-contracts.md`. **Status: implementada e validada ao vivo (com 2 migrations finais de ajuste/rateio aguardando aplicação).**

Entregas realizadas: modelos de contrato versionados com placeholders
baseados nos contratos de referência da Qarvon, preenchimento e geração
de minuta imutável, exportação em PDF, vigência, renovação vinculada,
rescisão com motivo e alertas de vencimento. Assinatura continua externa
(Autentique, referenciada por link do Google Drive).

---

# Fase 7 — Financeiro

Spec: `docs/specs/08-finance.md`. **Status: implementada (núcleo validado ao vivo; geração mensal por contrato/recorrência e rateio DRE aguardando aplicação de migrations corretivas e revalidação).**

Entregas realizadas: contas financeiras, categorias com grupo da DRE,
centros de custo, contas a receber/pagar, pagamentos parciais, despesas
recorrentes, fluxo de caixa, DRE gerencial com classificação por
serviço/rateio, MRR/ARR simplificados e margem de contribuição por
cliente. Regime de caixa e competência nunca misturados (`docs/METRICS.md`).

---

# Fase 8 — Fechamento operacional V1 (Dashboard gerencial, Central do cliente e Relacionamento)

**Status: implementada, aguardando validação ao vivo após aplicação das migrations finais.**

Entregas realizadas na V1 (escopo aprovado para encerramento da primeira
versão, sem iniciar V2):

- Dashboard gerencial (`/dashboard`) com filtro por período e indicadores reais financeiros, comerciais, produção, agenda, contratos e alinhamentos atrasados
- Central do cliente em abas (`/clientes/[id]`)
- Relacionamento e registro de reuniões de alinhamento com frequência configurável (`client_alignment_meetings`)

---

# V2 — Expansões futuras (não iniciada)

Sem spec formal ainda — apenas candidatas registradas em
`docs/REFERENCES.md` e nesta seção, **fora do escopo da V1**:

Google Ads, métricas orgânicas do Instagram, inteligência artificial,
melhorias mobile, outras automações.

---

# Estado atual

Implementação da V1 concluída (Fases 0–8). Ver `docs/PROGRESS.md` e
`docs/V1_RELEASE_PROPOSAL.md` para o estado detalhado por módulo,
bloqueios externos pendentes, checklist de implantação (`docs/DEPLOY_CHECKLIST.md`)
e critério formal de encerramento da V1 mediante aprovação do proprietário.

# Fora do roadmap (sem decisão explícita)

- Portal do cliente
- Sistema de assinatura SaaS / cobrança pelo uso do software
- Gestão de múltiplas agências como produto comercial
- Integração com WhatsApp Web / disparos em massa
- Aplicativo mobile nativo
- Funcionalidades de inteligência artificial

Só adicionar após decisão explícita do produto.
