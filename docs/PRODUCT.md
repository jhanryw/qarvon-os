# Qarvon OS — Product Specification

Requisitos detalhados de Clientes, Tráfego pago, Produção, Agenda,
Contratos e evolução do CRM estão em `docs/specs/`. Este documento é a
fonte de verdade para o que já é produto consolidado: usuários, CRM e
Financeiro.

# 1. Usuários

Uso exclusivamente interno. Inicialmente 3 usuários, todos com acesso
irrestrito aos módulos internos (sem RBAC granular nesta fase — ver
`docs/DECISIONS.md`):

- **Gestor** — tráfego pago, comercial, financeiro, relacionamento
- **Yasmim** — planejamento editorial, roteiros, calendário
- **Heitor** — captação, produção audiovisual, edição

Tipos básicos de `profiles.role` (mantido do ciclo anterior):

ADMIN
SALES

Novos papéis podem ser adicionados posteriormente, quando houver
necessidade real de restrição (`CLAUDE.md` §16, §19).

---

# 2. Clientes

Especificação completa: `docs/specs/02-clients.md`. Resumo:

O cliente é a entidade central do sistema. Cadastro contempla: nome
fantasia, razão social, CPF/CNPJ, segmento, endereço, contatos (WhatsApp,
e-mail, Instagram, site), responsáveis internos, status, data de início
do relacionamento, links do Google Drive, briefing, observações.

Serviços contratados são entidades relacionais (`client_services`): um
cliente pode contratar múltiplos serviços com condições diferentes
(forma de contratação, pagamento único ou recorrente, valor, periodicidade,
vencimento, vigência).

A página individual do cliente adapta sua navegação conforme os serviços
contratados. Seções gerais (implementadas nesta fase): Visão geral, Dados
cadastrais, Serviços, Acessos, Histórico. Seções que dependem de módulos
ainda não implementados (Reuniões, Contratos, Financeiro, Indicadores de
tráfego, Kanban de produção) aparecem apenas quando o módulo
correspondente existir.

Nenhuma senha de cliente é armazenada em texto puro.

---

# 3. CRM

## 3.1 Lead

Um lead representa uma oportunidade comercial.

Campos mínimos de criação:

- nome
- telefone/WhatsApp
- empresa
- origem
- responsável
- observação opcional

Campos adicionais:

- email
- Instagram
- site
- segmento
- cidade
- estado
- serviço de interesse
- valor potencial
- campanha
- faturamento/faixa de faturamento
- temperatura
- próxima ação
- data da próxima ação

O cadastro inicial deve permanecer rápido.

---

# 4. Pipeline

O pipeline deve ser configurável.

Pipeline inicial sugerido:

1. Novo Lead
2. Contato Iniciado
3. Qualificado
4. Reunião Agendada
5. Reunião Realizada
6. Proposta Enviada
7. Negociação
8. Fechado
9. Perdido

Os estágios não devem ser hardcoded.

Devem possuir:

- id
- nome
- ordem
- probabilidade
- tipo
- ativo

Tipos especiais:

OPEN
WON
LOST

---

# 5. Kanban

O CRM deve possuir visualização Kanban.

Cada card deve mostrar prioritariamente:

- nome
- empresa
- responsável
- valor potencial
- origem
- próxima ação
- tempo no estágio

Mover o card entre colunas deve alterar o estágio e gerar histórico.

---

# 6. Lista

Além do Kanban deve existir visualização em tabela.

Filtros importantes:

- responsável
- estágio
- origem
- período
- serviço
- segmento
- campanha

Pesquisa:

- nome
- empresa
- telefone
- email

---

# 7. Página do lead

A página individual deve concentrar:

## Dados

Informações do lead.

## Oportunidade

- estágio
- responsável
- valor
- serviço
- probabilidade

## Próxima ação

- ação
- data
- responsável

## Timeline

Exibir cronologicamente:

- criação
- mudanças de estágio
- ligações
- mensagens
- reuniões
- observações
- propostas
- fechamento
- perda

---

# 8. Atividades

Tipos iniciais:

CALL
WHATSAPP
MEETING
NOTE
EMAIL
FOLLOW_UP
PROPOSAL

Atividades devem possuir:

- lead
- tipo
- responsável
- data
- descrição
- created_at

---

# 9. Perdas

Ao mover um lead para LOST, exigir motivo.

Motivos devem ser configuráveis.

Exemplos:

- preço
- sem orçamento
- não respondeu
- timing
- concorrente
- não qualificado
- desistiu
- outro

Nunca excluir leads perdidos.

---

# 10. Fechamento

Ao marcar como WON, registrar:

- data do fechamento
- valor vendido
- serviço
- responsável
- modelo de cobrança
- recorrência
- duração quando aplicável

Ao fechar, permitir selecionar os serviços contratados e converter o lead
em cliente (`clients`/`client_services`, §2) sem duplicar registro
(`docs/specs/05-crm.md`). Posteriormente isso originará contrato e
financeiro (Fases 6 e 7, `docs/ROADMAP.md`).

---

# 11. Metas

Tipos iniciais:

REVENUE
NEW_MRR
DEALS_WON
MEETINGS
PROPOSALS
LEADS

Meta deve possuir:

- período
- tipo
- valor alvo
- responsável opcional
- organização

Metas coletivas não possuem responsável.

---

# 12. Dashboard CRM

## KPIs principais

- leads recebidos
- leads qualificados
- reuniões
- propostas
- vendas
- receita vendida
- novo MRR
- ticket médio
- conversão geral
- lead time médio
- pipeline aberto
- pipeline ponderado

## Funil

Mostrar:

Leads
Qualificados
Reuniões
Propostas
Fechamentos

Mostrar volume e conversão entre etapas.

## Meta

Mostrar:

- meta
- realizado
- percentual
- restante
- ritmo necessário

## Pipeline

Mostrar:

- quantidade por estágio
- valor por estágio
- pipeline total
- pipeline ponderado

## Origem

Mostrar:

- leads
- vendas
- conversão
- receita
- ticket

por origem.

## Responsável

Mostrar:

- leads
- reuniões
- propostas
- fechamentos
- receita
- conversão

por responsável.

---

# 13. Lead time

Lead time deve ser calculado utilizando eventos históricos.

Métricas desejadas:

- criação → primeiro contato
- criação → qualificação
- qualificação → reunião
- reunião → proposta
- proposta → fechamento
- criação → fechamento
- tempo médio em cada estágio

Não calcular utilizando apenas updated_at.

---

# 14. Financeiro

Áreas (Fase 7 do roadmap, `docs/specs/08-finance.md`):

- contratos
- contas a receber
- contas a pagar
- contas financeiras
- categorias
- centros de custo
- fluxo de caixa
- DRE

---

# 15. Contas financeiras

Exemplos:

Banco
Caixa
Conta digital

Campos:

- nome
- tipo
- saldo inicial
- ativo

---

# 16. Contas a receber

Campos:

- cliente/contrato
- descrição
- competência
- vencimento
- valor
- status
- conta financeira
- data do recebimento
- valor recebido

Status:

PENDING
PAID
OVERDUE
CANCELLED

---

# 17. Contas a pagar

Campos:

- fornecedor
- descrição
- categoria
- centro de custo
- competência
- vencimento
- valor
- status
- conta financeira
- data do pagamento
- valor pago

---

# 18. Fluxo de caixa

Separar:

REALIZADO
PREVISTO

Visões:

- hoje
- 7 dias
- 30 dias
- 60 dias
- 90 dias
- personalizado

Nunca misturar automaticamente regime de caixa com regime de competência.

---

# 19. DRE

A DRE será gerencial e baseada em competência.

Estrutura inicial:

Receita Bruta

(-) Deduções

= Receita Líquida

(-) Custos Diretos

= Margem Bruta

(-) Despesas Operacionais

= Resultado Operacional

A estrutura deverá ser configurável por categorias financeiras.

---

# 20. Fora do escopo atual

Não implementar até aprovação explícita:

- portal do cliente
- sistema de assinatura SaaS / cobrança pelo uso do software
- gestão de múltiplas agências como produto comercial
- integração com WhatsApp Web / disparos em massa
- aplicativo mobile nativo
- inteligência artificial
- RH / folha
- fiscal / emissão de nota
- gestão de estoque / compras
- atendimento omnichannel

Gestão de clientes, produção, tráfego pago, agenda e contratos **não estão
mais fora de escopo** — ver `docs/ROADMAP.md` e `docs/specs/`.
