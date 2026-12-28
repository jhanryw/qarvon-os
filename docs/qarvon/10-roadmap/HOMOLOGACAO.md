# Homologação na aplicação hospedada (proprietário)
Use apenas dados fictícios. Marque cada linha; um "não" interrompe a publicação seguinte.

## Antes de publicar
1. Backup do banco.
2. Rodar `supabase/maintenance/17_diagnostico_pendentes_lancamento.sql` (só leitura).
3. Aplicar, nesta ordem, só o que estiver PENDENTE (SQL e rollback em `docs/MIGRATIONS_PENDENTES.md`).
4. Rodar o diagnóstico de novo: tudo `aplicada`. Só então publicar o código.

## Fluxo comercial ponta a ponta
| # | Passo | Esperado | OK? |
|---|---|---|---|
| 1 | Abrir o formulário público em aba anônima, com `?utm_source=teste` | lead no CRM com origem; aviso recebido | |
| 2 | Agendar pelo link | reunião na Agenda; e-mail de confirmação (se o provedor estiver configurado) | |
| 3 | No lead, abrir "Mesa comercial", preencher diagnóstico e notas | score e classificação; versão 1 | |
| 4 | Simular sem informar custos | botão de proposta desligado | |
| 5 | Informar custos, impostos e taxa reais | margem e preço mínimo aparecem só para ADMIN | |
| 6 | Modo apresentação | sem custo, margem ou preço mínimo | |
| 7 | Gerar versão e abrir o PDF | 7 páginas, marca atual, sem custo/margem/preço de módulo | |
| 8 | Entrar como usuário de vendas | vê diagnóstico; não vê preço nem PDF | |
| 9 | Fechar o lead como ganho | cliente criado, histórico mantido | |
| 10 | Criar serviço e contrato, registrar assinatura externa | contrato ativo | |
| 11 | Lançar a cobrança e registrar um recebimento | saldo correto no Financeiro | |
| 12 | Celular: repetir 3 e 7 | sem rolagem horizontal | |

Passos 1 a 8 e 9 a 11 têm cobertura local em cenários separados (`supabase/tests/e2e`). **Nenhum substitui este roteiro:** localmente não há Google, Meta, e-mail nem o login real do Supabase, e não há um cenário único que ligue a proposta ao contrato.

## Configuração do funil (uma vez, no app)
Etapas sugeridas: Novo · Contato feito · Diagnóstico agendado · Diagnóstico realizado · Proposta enviada · Negociação · Ganho · Perdido.
Motivos de perda sugeridos: Sem verba · Sem decisor · Sem capacidade de entrega · Preço · Prazo · Escolheu outro · Fora do perfil · Sem resposta · Risco ou conformidade.
