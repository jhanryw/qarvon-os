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

Spec: `docs/specs/04-production.md` (requisitos registrados, não
implementado nesta sessão).

Entregas previstas: Kanban operacional por cliente de social media,
tarefas, roteiros, calendário editorial, recorrências, integração Google
Drive (links, nunca armazenamento de mídia no Supabase).

---

# Fase 4 — CRM

Spec: `docs/specs/05-crm.md`.

O CRM já existe (Fases M0-M2 do roadmap anterior, ver `docs/AUDIT.md`) e é
preservado integralmente. Esta fase é evolução, não criação:

- Integração do formulário próprio (`github.com/jhanryw/form`) via
  endpoint de intake já existente
- Conversão de lead fechado (WON) em cliente, sem duplicar registro
- Preservação do histórico comercial (já implementado —
  `lead_stage_history`, imutável)

---

# Fase 5 — Agenda

Spec: `docs/specs/06-scheduling.md` (requisitos registrados, não
implementado nesta sessão).

Entregas previstas: agenda interna integrando calendários da equipe,
agenda pública de disponibilidade comercial do gestor, Google Calendar,
Google Meet, confirmações/cancelamentos/reagendamentos.

---

# Fase 6 — Contratos

Spec: `docs/specs/07-contracts.md` (requisitos registrados, não
implementado nesta sessão — modelo de referência ainda não auditado).

Entregas previstas: modelos de contrato, preenchimento manual, geração de
minuta/PDF, vigência e renovação. Assinatura continua externa (Autentique).

---

# Fase 7 — Financeiro

Spec: `docs/specs/08-finance.md`.

Corresponde ao antigo M7-M11 do roadmap anterior (`docs/DATABASE.md` ainda
registra o schema conceitual dessas fases). Entregas previstas: receitas,
despesas, contas a pagar/receber, fluxo de caixa, DRE gerencial,
rentabilidade por cliente. Regime de caixa e competência nunca misturados
(`docs/METRICS.md`).

---

# Fase 8 — Expansões

Sem spec formal ainda — apenas candidatas registradas em
`docs/REFERENCES.md` e nesta seção, fora do roadmap atual:

Google Ads, métricas orgânicas do Instagram, inteligência artificial,
melhorias mobile, outras automações.

---

# Sessão atual

Trabalho desta sessão: Fase 0 completa, Fase 1 e início da Fase 2,
conforme dependências. Ver `docs/PROGRESS.md` para o estado exato de
execução e a próxima tarefa recomendada.

# Fora do roadmap (sem decisão explícita)

- Portal do cliente
- Sistema de assinatura SaaS / cobrança pelo uso do software
- Gestão de múltiplas agências como produto comercial
- Integração com WhatsApp Web / disparos em massa
- Aplicativo mobile nativo
- Funcionalidades de inteligência artificial

Só adicionar após decisão explícita do produto.
