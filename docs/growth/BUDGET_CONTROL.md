# Verba e autonomia das contas de anúncios (Incremento 3)

## O que a Marketing API informa
Fonte: referência oficial de `Ad Account` (consultada em 16/12/2026).

| Campo | Significado | Uso |
|---|---|---|
| `balance` | **valor a pagar** ("bill amount due"), não é saldo disponível | "Valor a pagar à Meta" |
| `spend_cap` / `amount_spent` | limite de gastos da conta e consumo contra ele (0 = sem limite) | verificado, restante do limite |
| `is_prepay_account` | pré ou pós-pago (exige permissão de anunciante/gestor) | modalidade, se não configurada |
| `funding_source_details` | dados do meio de pagamento; a documentação não define saldo disponível | **não usado** |

**Conclusão: o saldo pré-pago disponível não é obtido pela API.** O controle é manual assistido.
A documentação só declara a unidade (centavos) de `spend_cap`; assumimos a mesma para `amount_spent` e `balance`. **Conferir no Gerenciador após a primeira sincronização.**

## Regras
- Saldo estimado = última leitura informada + recargas e ajustes posteriores − gasto sincronizado após a leitura × (1 + impostos %).
- Leitura com data de dia anterior desconta o dia inteiro (conservador).
- Origem exibida: verificado, informado manualmente, estimado ou indisponível; "desatualizado" quando a sincronização falhou ou passou do prazo.
- Média: últimos N dias completos (7), ignorando dias sem veiculação programada. Média zero: autonomia não calculada.
- Havendo limite de gastos menor que o saldo, vale o limite. Pós-pago sem limite: indisponível.
- Faixas: < 3, < 2, < 1 dia e esgotada. "Esgotada" não confirma que a campanha parou.
- Um registro e um alerta por conta. Evento só quando piora; recarga ou nova leitura rearma; salto gera só o mais grave; lembrete opcional enquanto crítico.
- Com sincronização desatualizada, nada é criado nem resolvido.
- Nenhum pagamento, recarga, orçamento ou campanha é alterado.

## Eventos para o push (Incremento 4)
`ad_budget_events` (LOW_3D, LOW_2D, LOW_1D, DEPLETED, REMINDER, RESOLVED), único por `(organization_id, dedupe_key)`.

## Implantação
1. Backup. 2. Aplicar `supabase/migrations/20261230100000_ad_account_budget.sql`. 3. Publicar. 4. O job `meta-marketing-sync` já cobre a verba. 5. Registrar o saldo atual de cada conta.

## Voltas de versão
- O código `740c695` funciona sobre o banco migrado.
- Voltar só o código depois de existirem alertas de verba: o Cockpit antigo os conta como desvio de orçamento. Resolver com `update public.meta_marketing_alerts set resolved_at = greatest(now(), first_seen_at) where resolved_at is null and type = 'LOW_BALANCE';`
- Rollback completo: `rollback/20261230100000_ad_account_budget.rollback.sql` (apaga registros de saldo, recargas, configurações e eventos).

## Limites
- Recarga não registrada ou gasto ainda não sincronizado distorcem a estimativa; refaça a leitura periodicamente.
- Conta compartilhada entre clientes não existe no modelo atual (uma conta pertence a um cliente).
- Orçamento de campanha e limite de crédito não são sincronizados.
