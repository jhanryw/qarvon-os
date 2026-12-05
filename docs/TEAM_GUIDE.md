# Qarvon OS — Guia Rápido da Equipe (V1)

Guia prático de uso diário e semanal para os três perfis da Qarvon Media, utilizando apenas as funcionalidades existentes na V1.

---

## Mapa rápido de navegação

- **Visão geral**: `/dashboard` — Dashboard gerencial (indicadores financeiros, comerciais, produção, agenda, contratos e alinhamentos atrasados).
- **Clientes**: `/clientes` e `/clientes/[id]` — Central do cliente (Visão geral, Serviços, Contratos, Financeiro, Produção, Tráfego pago, Agenda, Relacionamento, Documentos e links).
- **Tráfego pago**: `/trafego-pago` e `/trafego-pago/[clientId]` — Contas, verbas, indicadores, alertas, relatórios semanais e registro de otimizações.
- **Produção**: `/producao` — Kanban por cliente (`/producao/[clientId]`), `/producao/todas`, `/producao/minhas-tarefas`, `/producao/calendario` (publicações) e `/producao/gravacoes` (captações).
- **Comercial**: `/crm/pipeline` (Kanban), `/crm` (lista de leads) e `/crm/dashboard`.
- **Contratos**: `/contratos` e `/contratos/modelos`.
- **Financeiro**: `/financeiro`, `/financeiro/receber`, `/financeiro/pagar`, `/financeiro/contas`, `/financeiro/recorrencias`.
- **Agenda**: `/agenda` (e `/configuracoes/agenda` para conectar Google Calendar e configurar disponibilidade comercial).
- **Configurações**: `/configuracoes/pipeline`, `/configuracoes/producao`, `/configuracoes/servicos`, `/configuracoes/integracoes/meta`, `/configuracoes/integracoes/meta-marketing`.

---

## 1. Administrador e Gestor de Tráfego

Responsável pela saúde executiva da agência, funil comercial, contratos, financeiro, relacionamento e gestão de tráfego pago.

### Rotina diária

1. **Abertura do dia (`/dashboard` e `/agenda`)**:
   - Conferir no **Dashboard gerencial** (`/dashboard`) o filtro de período e verificar:
     - Alertas de tráfego pago ativos.
     - Tarefas de produção atrasadas.
     - Contratos vencidos ou próximos do vencimento.
     - **Clientes sem alinhamento recente** (com link direto para o cliente).
   - Abrir `/agenda` na visão **Dia** ou **Semana** para checar reuniões, gravações (`Captação`) e prazos de entrega (`Prazo`).
2. **Comercial e CRM (`/crm/pipeline` e `/crm`)**:
   - Acompanhar novos leads recebidos no Kanban e verificar leads com **próxima ação** pendente/vencida.
   - Ao abrir o drawer de um lead: registrar interações (ligação, WhatsApp, reunião, nota), atualizar `Próxima ação` e `Data da próxima ação`.
   - Para leads qualificados: gerar/copiar o **link de agendamento público** (quando `SUPABASE_SERVICE_ROLE_KEY` estiver configurada) ou agendar reunião direto em `/agenda`.
   - Criar/editar **propostas** (`DRAFT` → `SENT` → `ACCEPTED`/`REJECTED`) no drawer do lead.
   - Ao fechar negócio (arrastar para etapa **Ganho**): preencher `MRR`, `TCV`, selecionar os **serviços contratados** e confirmar se cria novo cliente ou vincula a um cliente existente sugerido (nunca unificar no escuro).
3. **Tráfego pago (`/trafego-pago` e `/trafego-pago/[clientId]`)** *(após conexão da Meta Marketing API)*:
   - Verificar em `/trafego-pago` se alguma conta está com erro/atraso de sincronização.
   - Nos clientes com alertas ativos: conferir consumo de verba vs. ritmo planejado (`BudgetSummary`) e custo por resultado no Meta Ads Manager.
   - Quando aplicar ajustes reais no Meta Ads Manager, registrar no **Histórico de otimizações** de `/trafego-pago/[clientId]` (data, campanha opcional, descrição, motivo e resultado esperado).
4. **Financeiro diário (`/financeiro/receber` e `/financeiro/pagar`)**:
   - Dar baixa em recebimentos de mensalidades e pagamentos de despesas realizados no dia (suporta pagamento parcial e total).

### Rotina semanal

1. **Relatórios semanais de tráfego (`/trafego-pago/[clientId]`)**:
   - Selecionar o período da semana, escolher o modelo de relatório (`Mensagens / WhatsApp`, `E-commerce`, `Reconhecimento`, `Geração de leads` ou `Personalizado`), marcar/ordenar métricas, ativar comparação com período anterior, copiar o texto gerado e enviar ao cliente via WhatsApp.
2. **Acompanhamento de clientes (`/clientes/[id]` → aba `Relacionamento`)**:
   - Realizar e registrar reuniões de alinhamento com resumo, feedback, solicitações, decisões, próximos passos e pendências para manter o indicador de acompanhamento em dia.
3. **Revisão comercial e financeira (`/crm/dashboard` e `/financeiro`)**:
   - Em `/crm/dashboard`: revisar leads recebidos, propostas, fechamentos, motivos de perda e conversão da semana.
   - Em `/financeiro`: conferir contas a receber vencidas (inadimplência), fluxo de caixa realizado vs. previsto, DRE gerencial e margem de contribuição por cliente.
   - No início de cada mês (ou fechamento semanal de virada): clicar em **Gerar contas do mês (contratos + recorrências)** em `/financeiro` e confirmar que não há receita em "pendente de classificação".
4. **Contratos (`/contratos`)**:
   - Revisar contratos próximos do vencimento, gerar renovações (`Renovar` cria uma nova minuta vinculada) e atualizar assinaturas registradas com link do Google Drive + data.

---

## 2. Responsável por Planejamento e Roteiros

Responsável pelo planejamento editorial, criação de roteiros, distribuição de entregas no calendário e acompanhamento de aprovações/publicações.

### Rotina diária

1. **Minhas tarefas e visão geral (`/producao/minhas-tarefas` e `/producao/todas`)**:
   - Abrir `/producao/minhas-tarefas` para ver as demandas atribuídas a você, ordenadas/filtradas por prazo ou prioridade.
   - Usar `/producao/todas` (com filtros de **Cliente**, **Responsável**, **Prioridade**, **Etapa** e **Prazo**) para checar gargalos do time.
2. **Kanban por cliente (`/producao/[clientId]`)**:
   - Abrir o card da tarefa no drawer lateral para escrever ou atualizar:
     - **Descrição** e **Roteiro**.
     - **Links do Google Drive** (um por linha, com referências ou documentos de roteiro).
     - **Captação** (`capture_date`), **Prazo** (`production_deadline`) e **Publicação** (`publish_date`).
   - Registrar comentários internos no drawer da tarefa para alinhamento com captação/edição.
   - Mover o card conforme o avanço do fluxo (ex.: Planejamento → Roteiro → Pronto para captação → Edição → Aprovação → Publicado).
   - **Aprovação**: enviar ao cliente via WhatsApp fora do sistema e, após retorno, mover o card no Kanban.
3. **Recorrências**:
   - Ao concluir uma tarefa configurada com recorrência (`Semanal`, `Quinzenal`, `Mensal`) movendo-a para a **última etapa ativa** do Kanban, conferir que a próxima ocorrência foi criada automaticamente na primeira etapa.
   - Caso precise pausar uma entrega sem apagar histórico, abrir o drawer da tarefa e clicar em **Arquivar** (pode ser reexibida depois em `/producao/todas` marcando **Mostrar arquivadas**).

### Rotina semanal

1. **Planejamento do calendário editorial (`/producao/calendario`)**:
   - Abrir `/producao/calendario` para visualizar o mês completo por data de publicação (`publish_date`).
   - Reorganizar dias de publicação arrastando e soltando os cards diretamente entre as datas do calendário.
   - Conferir lacunas de conteúdo por cliente e cadastrar novas tarefas/roteiros com antecedência em `/producao/[clientId]`.
2. **Alinhamento com captação (`/producao/gravacoes` e `/agenda`)**:
   - Garantir que todas as tarefas que exigem gravação tenham `Roteiro`, `Responsável` e `Captação` (`capture_date`) preenchidos antes da janela semanal de gravações.
   - Consultar `/agenda` para evitar choque entre gravações e reuniões de alinhamento com o cliente.
3. **Revisão de alinhamentos (`/clientes/[id]`)**:
   - Antes ou depois de reuniões de alinhamento com clientes de social media, consultar a aba **Relacionamento** de `/clientes/[id]` para verificar decisões e solicitações registradas que impactam a pauta da semana seguinte.

---

## 3. Responsável por Captação e Produção Audiovisual

Responsável pelas gravações em campo/estúdio, organização dos brutos no Drive, edição e entrega dentro dos prazos.

### Rotina diária

1. **Agenda de gravações e compromissos (`/producao/gravacoes` e `/agenda`)**:
   - Consultar `/producao/gravacoes` (agrupada por dia a partir da data de **Captação** das tarefas) para saber exatamente o que gravar hoje e nos próximos dias.
   - Consultar `/agenda` (visão **Dia** ou **Semana**) para visualizar o conjunto de gravações (roxo), prazos de entrega (âmbar) e reuniões (azul).
2. **Execução e entrega no Kanban (`/producao/minhas-tarefas` e `/producao/[clientId]`)**:
   - Antes de gravar: abrir o card da tarefa para ler o **Roteiro**, a **Descrição** e eventuais **Links do Google Drive** de referência.
   - Após captação/edição:
     - Atualizar os **Links do Google Drive** na tarefa (pasta de brutos / vídeo editado — nunca enviar arquivos de vídeo para dentro do Qarvon OS).
     - Registrar comentários no drawer se faltar material ou houver ajuste técnico.
     - Mover o card para a etapa seguinte do Kanban (ex.: de Captação → Edição → Aprovação).
   - Se uma data de captação ou prazo mudar, atualizar diretamente no formulário de edição da tarefa dentro do drawer.

### Rotina semanal

1. **Conferência da agenda da próxima semana (`/producao/gravacoes` e `/producao/todas`)**:
   - Na sexta-feira ou segunda-feira de manhã, revisar `/producao/gravacoes` para confirmar todas as diárias da semana seguinte.
   - Filtrar `/producao/todas` por seu nome ou por **Prazo** para garantir que roteiros e aprovações necessários para as próximas gravações já estejam prontos — sinalizando pendências nos comentários da tarefa ou com o responsável por planejamento.
2. **Organização de entregas (`/producao/calendario`)**:
   - Conferir as datas de publicação da semana em `/producao/calendario` para priorizar a edição dos materiais com publicação mais próxima.
3. **Google Calendar (`/configuracoes/agenda`)**:
   - Manter a própria conta Google conectada em `/configuracoes/agenda` (quando a integração OAuth estiver ativa) para que gravações e reuniões fiquem visíveis e sem conflito de horário com a equipe.
