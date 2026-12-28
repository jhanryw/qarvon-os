# Gateway e caixa — pesquisa preliminar (27/12/2026)
**Decisão pendente do fundador. Nenhuma conta criada.**

## Asaas (primeira hipótese)
| Item | O que foi lido | Confiança |
|---|---|---|
| Pix / boleto | Página oficial mostra "R$ 1,99" e "R$ 0,99" sem dizer qual vale ([preços](https://www.asaas.com/precos-e-taxas)); blogs de dez/2026 citam R$ 2,15 (R$ 1,08 nos 3 primeiros meses) | **conflitante: conferir logado** |
| Débito | R$ 0,35 + 1,89% (oficial) | lida |
| Crédito | R$ 0,49 + 2,99% à vista · 3,49% (2–6x) · 3,99% (7–12x) — **só em blogs** | baixa |
| Antecipação | 1,25% a.m. à vista, 1,70% a.m. parcelado — só em blogs | baixa |
| Liquidação crédito | ~D+32 (blog) | baixa |
| Webhook | token no header `asaas-access-token`; entrega "ao menos uma vez"; guardar `id` do evento; fila pausa após 15 falhas ([docs](https://docs.asaas.com/docs/sobre-os-webhooks)) | oficial |
| Sandbox | conta separada, `api-sandbox.asaas.com/v3` ([docs](https://docs.asaas.com/docs/sandbox)) | oficial |
[L] Chargeback, reembolso, suporte e elegibilidade. [L] Efí, Mercado Pago, Stripe, InfinitePay: não comparados com fonte oficial nesta rodada.

## Custo ilustrativo no crédito (usando as taxas de blog; refazer com as oficiais)
Fórmula: líquido = TCV − TCV×taxa − 0,49×parcelas. Sem antecipação.
| TCV | 3x (3,49%) | 6x (3,49%) | 12x (3,99%) |
|---|---|---|---|
| R$ 9.000 | R$ 8.684,43 | R$ 8.682,96 | R$ 8.635,02 |
| R$ 12.000 | R$ 11.579,73 | R$ 11.578,26 | R$ 11.515,32 |
| R$ 15.000 | R$ 14.475,03 | R$ 14.473,56 | R$ 14.395,62 |
Antecipar reduz mais o líquido e adianta caixa, não receita. Pix em 6 parcelas custa poucos reais, com risco de inadimplência.

## Política de caixa (proposta)
- Separar contrato (TCV), recebido, a receber e saldo a executar.
- Provisionar imposto e gateway no recebimento; reservar o custo de execução dos meses futuros.
- Não tratar TCV adiantado como lucro livre. Registrar tudo no Financeiro do OS.
- Planilha: `06-materials/qarvon-contingencia.xlsx` (aba Preço).

## Contingência para 04/01
Pix manual (chave própria) ou link gerado por você; conferir no extrato; lançar no OS. Integração automática fica para janeiro.
