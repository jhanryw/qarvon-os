# Qarvon OS — Checklist de Onboarding de Clientes Reais (V1)

Checklist operacional para cadastrar os clientes reais da Qarvon Media na V1 do sistema.

> [!IMPORTANT]
> **Regra de integridade:** nunca cadastre clientes fictícios como se fossem clientes reais. Se o ambiente ainda contiver registros de teste (`TESTE QA...`, `QA Teste Empresa...`), arquive ou remova esses registros de teste antes de iniciar a operação real para não contaminar KPIs comerciais, financeiros ou operacionais.

---

## 0. Pré-requisitos da organização (fazer uma única vez antes do 1º cliente)

- [ ] Confirmar acesso dos 3 usuários da equipe (`/login` levando a `/dashboard`, nunca `/sem-acesso`).
- [ ] **Serviços e categorias DRE (`/configuracoes/servicos` e `/financeiro/contas`)**:
  - [ ] Conferir os tipos de serviço ativos (`service_types`).
  - [ ] Vincular a **categoria financeira padrão** de cada tipo de serviço em `/configuracoes/servicos` (obrigatório para a receita contratual entrar corretamente na DRE sem cair em "pendente de classificação").
  - [ ] Cadastrar as contas financeiras reais em `/financeiro/contas` (ex.: conta bancária PJ, caixa) com saldo inicial correto e revisar categorias de receita/despesa e centros de custo.
- [ ] **Pipeline e etapas de produção**:
  - [ ] Conferir as etapas comerciais em `/configuracoes/pipeline`.
  - [ ] Conferir/ajustar as etapas do Kanban de produção em `/configuracoes/producao` (ex.: Planejamento, Roteiro, Captação, Edição, Aprovação, Publicado — garantindo que a última etapa ativa represente conclusão para disparo correto de recorrências).
- [ ] **Integrações externas (quando habilitadas)**:
  - [ ] Meta Marketing API configurada em `/configuracoes/integracoes/meta-marketing` (para clientes com tráfego pago).
  - [ ] Google Calendar conectado por usuário e disponibilidade comercial configurada em `/configuracoes/agenda` (para reuniões e agenda pública).

---

## 1. Dados cadastrais e contatos (`/clientes` → "Novo cliente")

Preencher para cada cliente real ativo:

- [ ] **Nome fantasia** (obrigatório) e **Razão social**.
- [ ] **CPF/CNPJ** (necessário para preenchimento automático de minutas de contrato).
- [ ] **Segmento** e **Endereço** (necessário para minutas de contrato).
- [ ] **Contatos**:
  - [ ] **WhatsApp** (padronizado com DDD — usado também na deduplicação do CRM).
  - [ ] **E-mail**.
  - [ ] **Instagram** (`@empresa`).
  - [ ] **Site**.
- [ ] **Status**: `Ativo` (ou `Pausado` / `Encerrado`, se histórico).
- [ ] **Início do relacionamento**: data real de entrada do cliente na Qarvon.
- [ ] **Briefing** e **Observações**: objetivo do cliente, tom de voz, contatos adicionais de equipe/decisores e links gerais de referência.

---

## 2. Serviços e valores (`/clientes/[id]` → aba "Serviços contratados")

Para cada serviço contratado pelo cliente:

- [ ] Clicar em **Adicionar serviço**.
- [ ] Selecionar o **Tipo de serviço**.
- [ ] Definir **Cobrança**: `Recorrente` (com periodicidade) ou `Pagamento único`.
- [ ] Informar o **Valor** contratado, **Dia de vencimento** (quando recorrente) e **Vigência** (`starts_at` e `ends_at`, quando houver).

---

## 3. Contratos e datas de vencimento (`/contratos`)

- [ ] Revisar se os modelos em `/contratos/modelos` atendem ao objeto contratado.
- [ ] Em `/contratos`, criar contrato em **Minuta** (`DRAFT`) vinculando:
  - [ ] **Cliente** e **Modelo de contrato**.
  - [ ] **Serviços contratados** (`client_services`) vinculados ao contrato.
  - [ ] **Tipo de cobrança** (`Recorrente` ou `Pagamento único`), **Valor mensal** ou **Valor total**.
  - [ ] **Dia de vencimento** (`billing_day`) e **Forma de pagamento**.
  - [ ] **Início**, **Término**, **Prazo (meses)**, **Renovação automática**, dias de aviso prévio e multa rescisória.
- [ ] **Classificação financeira (rateio)**: se o contrato tiver múltiplos serviços, preencher e salvar o rateio do valor entre os serviços na página do contrato (`/contratos/[id]`).
- [ ] **Gerar minuta**, revisar placeholders substituídos e exportar o **PDF** (`/api/contratos/[id]/pdf`) para conferência e envio à assinatura externa (ex.: Autentique).
- [ ] Quando assinado e vigente:
  - [ ] Alterar status para **Em vigor** (`ACTIVE`).
  - [ ] Registrar o **Link do documento assinado (Google Drive)** e a **Data da assinatura** em `/contratos/[id]`.

---

## 4. Financeiro do cliente (`/financeiro`)

- [ ] Confirmar que o contrato está `Em vigor` e com rateio/categoria definidos.
- [ ] Em `/financeiro`, clicar em **Gerar contas do mês (contratos + recorrências)** ou cadastrar manualmente em `/financeiro/receber` caso haja cobrança pontual anterior ao ciclo atual.
- [ ] Conferir se a conta a receber aparece em `/financeiro/receber` com valor e **data de vencimento** corretos.
- [ ] Se houver custo direto exclusivo do cliente (ex.: freelancer, captação avulsa), lançar em `/financeiro/pagar` associando o **Cliente** e a **Categoria** (`DIRECT_COST`) para compor a margem de contribuição.

---

## 5. Tráfego pago: contas de anúncios e orçamentos

*(Aplicável somente a clientes com gestão de tráfego pago e após configuração da Meta Marketing API.)*

- [ ] Em `/configuracoes/integracoes/meta-marketing`, clicar em **Buscar contas na Meta** e vincular a(s) conta(s) de anúncios ao cliente.
- [ ] Executar **Importar histórico** (até 12 meses) e aguardar conclusão em `sync_log`; depois validar **Sincronizar agora**.
- [ ] Conferir métricas iniciais contra o Meta Ads Manager (especialmente `leads`, `conversations_started` e `purchases`).
- [ ] Em `/trafego-pago/[clientId]`, criar o **Período de verba** ativo informando:
  - [ ] Conta(s) de anúncios vinculadas (mesma moeda).
  - [ ] Data de início e fim do período.
  - [ ] **Verba planejada** do período.

---

## 6. Produção: responsáveis, rotinas recorrentes e calendários

*(Aplicável aos clientes com entregas de social media / audiovisual.)*

- [ ] Acessar `/producao/[clientId]`.
- [ ] Cadastrar as entregas do ciclo atual definindo para cada tarefa:
  - [ ] **Título**, **Tipo de conteúdo** (ex.: Reels, Carrossel), **Prioridade** e **Etapa** inicial.
  - [ ] **Responsável** (planejamento/roteiro ou captação/edição).
  - [ ] **Descrição** e **Roteiro**.
  - [ ] Datas: **Captação** (`capture_date`), **Prazo** (`production_deadline`) e **Publicação** (`publish_date`).
- [ ] Configurar **Recorrência** (`Semanal`, `Quinzenal` ou `Mensal`) nas tarefas contínuas para que novas ocorrências sejam geradas ao concluir a tarefa na última etapa do Kanban.
- [ ] Conferir no **Calendário editorial** (`/producao/calendario`) se as datas de publicação estão distribuídas corretamente.
- [ ] Conferir na **Agenda de gravações** (`/producao/gravacoes`) e na **Agenda** (`/agenda`) se as captações e prazos aparecem nas datas corretas.

---

## 7. Relacionamento e frequência de acompanhamento (`/clientes/[id]`)

- [ ] Abrir a aba **Relacionamento** em `/clientes/[id]`.
- [ ] Definir **Dias entre reuniões** (ex.: `15` ou `30` dias) e salvar — isso ativa o monitoramento de atraso no `/dashboard` gerencial ("Clientes sem alinhamento recente").
- [ ] Registrar a primeira reunião (onboarding / kickoff) informando data/hora, resumo, decisões, próximos passos, pendências e responsável.

---

## 8. Documentos e links

- [ ] **Contrato assinado**: salvo no Google Drive e referenciado em `/contratos/[id]` (`signed_file_url` + `signed_at`).
- [ ] **Links de materiais/roteiros/entregas**: adicionados no campo **Links do Google Drive** das respectivas tarefas em `/producao/[clientId]`.
- [ ] **Briefing**: registrado no cadastro do cliente (`/clientes/[id]` → **Editar**).
- [ ] **Limitação conhecida da V1**:
  - A aba **Documentos e links** em `/clientes/[id]` exibe `client.drive_links`, mas o formulário de criação/edição do cliente ainda não expõe campo para editar `drive_links` pela UI — mantenha links gerais do cliente em **Briefing/Observações** ou nas tarefas/contratos correspondentes.
  - **Nunca salve senhas ou credenciais de terceiros do cliente** em texto puro em nenhum campo (Briefing, Observações ou Tarefas); a seção "Acessos" permanece fora desta etapa por segurança (`docs/SECURITY.md` §4).
