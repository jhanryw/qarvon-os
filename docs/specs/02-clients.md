# Spec 02 — Clientes (Fase 1)

Status: implementado parcialmente nesta sessão (cadastro, serviços,
listagem, página individual com seções gerais). Ver `docs/PROGRESS.md`
para o que falta. Schema conceitual: `docs/DATABASE.md` §"Fase 1".
Decisões de modelagem: `docs/DECISIONS.md`.

## 1. Cadastro

Campos (nenhum obrigatório além de `trade_name`, para manter cadastro
rápido — `docs/VISION.md` §4): nome fantasia, razão social, CPF/CNPJ,
segmento, endereço, contatos (WhatsApp, e-mail, Instagram, site),
responsáveis internos, status, data de início do relacionamento, links
do Google Drive, briefing, observações.

## 2. Serviços contratados

Entidade relacional (`client_services`) — um cliente pode ter múltiplos
serviços com condições diferentes: forma de contratação, pagamento único
ou recorrente, valor, periodicidade, vencimento, vigência contratual.

Catálogo de serviços (`service_types`, seedado): Gestão de tráfego pago,
Social media, Produção audiovisual, Design, Outros serviços avulsos.

## 3. Página individual

Navegação adapta-se conforme os serviços contratados do cliente.

Seções gerais (implementadas nesta fase): Visão geral, Dados cadastrais,
Serviços, Acessos, Histórico.

Seções gerais que dependem de outro módulo (exibidas só quando esse
módulo existir): Reuniões (Fase 5), Contratos (Fase 6), Financeiro (Fase
7).

Seções específicas por serviço contratado (exibidas só quando o serviço
estiver contratado e o módulo correspondente existir):

- **Tráfego pago**: Indicadores, Contas de anúncios, Campanhas, Controle
  de verba, Relatórios, Otimizações (Fase 2)
- **Social media**: Kanban, Calendário editorial, Roteiros, Conteúdos,
  Captações (Fase 3)

## 4. Regras

- Nenhuma senha de cliente armazenada em texto puro (se "Acessos"
  guardar credencial de terceiro, cifrar como os tokens Meta,
  `docs/SECURITY.md` §4).
- `organization_id` nunca confiado vindo do frontend sem autorização
  (mesma regra de `leads`).
- Sem exclusão física — desativar via `status`.

## 5. Critério de conclusão

Um cliente pode ser cadastrado com ao menos um serviço, aparece na
listagem com filtro/busca básica, e sua página individual mostra os
dados reais e as seções gerais implementadas.
