# C2 — Growth Calculator: benchmarks do OS, revisões, relatório PDF e CRM

Status: implementado e validado localmente. **Não validado na aplicação hospedada. Nada commitado.** Calculadora pública **não implementada**. Base: `docs/growth/C1_GROWTH_CALCULATOR.md`.

## Migration `20261226100000_growth_calculator_c2` (rollback: `supabase/maintenance/rollback_20261226100000.sql`, testado)
Aditiva sobre a C1. **Ordem de implantação conjunta: 20261225100000 → 20261226100000 → deploy do código.** O código C2 exige as duas; a migration C2 substitui a assinatura de `save_growth_simulation` (a C1 de código não funcionaria só com a C2, mas a C1 nunca foi publicada).
- `growth_benchmarks`: `origin_class` (OS_B2B_ACQUISITION | OS_CLIENT_DEMAND | EXTERNAL_MARKET | MANUAL), `currency`, `lead_definition`, `import_ref`, `import_key` (importação idempotente).
- `public_forms.campaign_class` (B2B_ACQUISITION | CLIENT_DEMAND; nulo = não importável).
- `growth_simulations`: `purpose`, `company_name`, `recommendations`, `revision`, `archived_at`; novas tabelas `growth_simulation_revisions` (imutável, uma linha por salvamento) e `growth_report_exports` (registro de cada PDF; FK `restrict`).
- RPCs: `import_growth_benchmark`, `set_form_campaign_class`, `growth_period_currencies`, `archive_growth_simulation`, `delete_growth_simulation`, `record_growth_report_export`; `save_growth_simulation` (gera revisão) e `upsert_growth_benchmark` (cadastro manual não pode declarar origem OS) redefinidas.

## 1. Benchmarks do OS
- Fonte: as **mesmas contagens do dashboard de aquisição** (`forms_acquisition`: Forms + tráfego pago `ad_metrics_daily` + CRM/agenda/contratos). Nenhuma fórmula nova de negócio.
- Fluxo (ADMIN): classificar o formulário → escolher formulário e período → **Calcular** (prévia) → marcar métricas → **Confirmar importação**. O servidor recalcula; nada vem do navegador. Registro: fonte, período, amostra, definição da métrica, definição de lead, confiança (≥200 alta, ≥100 média, senão baixa) e contagens de origem (`import_ref`).
- Métricas: CPL (gasto vinculado ÷ contatos identificados), qualificação, agendamento, comparecimento (compareceu ÷ presença registrada), fechamento (contratos ÷ comparecidos), ticket médio. Amostra mínima 30 (10 no ticket); abaixo disso, ou sem gasto vinculado, gasto parcial, moeda mista/não BRL → **indisponível** com o motivo.
- Origens distintas e obrigatórias: aquisição B2B da Qarvon, geração de demanda para clientes, mercado externo, manual. **Regra de compatibilidade** (`lib/growth/compat.ts`, aplicada na interface e **validada no servidor ao salvar**): benchmarks de aquisição B2B nunca servem a simulações de demanda do cliente (e vice-versa); moeda diferente de BRL é bloqueada.
- Limitação: só formulários do OS entram na importação; campanhas sem formulário vinculado não geram benchmarks (não há objetivo/região padronizados no tráfego para casar com segurança). Região e objetivo ficam em branco nos importados.
- Snapshots: simulações guardam cópia dos benchmarks; editar, arquivar ou reimportar não as altera (inclusive ao salvar nova revisão).

## 2. Motor `growth-1.1.0` (revisão limitada)
- Aviso permanente `CONVERSION_NOT_MODELED`: o prazo de conversão **não** desloca valores no tempo; contratado ≠ realizado (competência) ≠ recebido (caixa).
- "Vendas inteiras prováveis" removido: o arredondamento para baixo é rotulado como arredondamento, sem valor estatístico.
- **Alavancas**: impacto recalculado pelo próprio motor de alterações padronizadas (+5 p.p. em cada taxa, CPL −10%, ticket +10%) sobre o resultado após custos (modo investimento) ou sobre a mídia necessária (modo meta); a menor taxa nominal fica só como referência. São comparações, não previsões.
- Sem sazonalidade/saturação.

## 3. Gestão de simulações
Cada salvamento cria uma **revisão imutável** (premissas, resultados, snapshot, recomendações). Abrir revisão antiga carrega rascunho; salvar cria nova. Duplicar, arquivar/restaurar (arquivada não aceita revisão), vincular a lead. **Excluir** só se arquivada, sem lead, sem cópias derivadas e sem relatório exportado (confirmação obrigatória; revisões saem por cascata).

## 4. Relatório PDF (`GET /api/growth/<id>/pdf?rev=N`)
Reaproveita `@react-pdf/renderer`. Construído a partir da **revisão salva** (o que foi apresentado). Conteúdo: identidade Qarvon, empresa, data, diagnóstico (texto determinístico, sem IA), investimento, meta, premissas por cenário, funil, cenários, capacidade, CAC, margem/viabilidade, alavancas, fontes dos benchmarks, ressalvas, recomendações escritas pelo responsável. **Confidencialidade**: benchmarks de aquisição B2B da Qarvon são omitidos; dados do OS aparecem só como "dados operacionais agregados" (sem slug, gasto ou contagens). Cada exportação é registrada.

## 5. CRM
Painel "Diagnósticos de crescimento" no perfil do lead (última simulação, meta, investimento, contratado Base, histórico). Somente leitura; não altera qualificação nem etapa. SALES vê apenas as simulações que criou.

## 6. Preparação da versão pública
Motor, validação, relatório e formatação são módulos puros (`engine`, `schema`, `report`, `format`) sem dependência de UI/servidor. Não foi criado novo mecanismo de captura; a versão pública deverá usar Forms/consentimento/CRM/agendamento/analytics existentes.

## Testes e validação
- Unitários: motor (alavancas por conta manual, ressalvas), importação (conta manual, amostras, moedas), compatibilidade de origens, relatório (conteúdo, ausência de dados internos, uso dos resultados salvos, PDF válido), permissões.
- Banco: `growth_calculator.sql` (C1 + snapshots) e `growth_c2.sql` (origem por classificação, idempotência, revisões imutáveis, arquivar/restaurar, exclusão com dependências, exportações, permissões, isolamento).
- Rollback C2 verificado (restaura funções C1).
- Compatibilidade: código publicado (commit fb2c2f2) com as migrations C1+C2 — aditivas; únicas alterações em objetos existentes: coluna nula `public_forms.campaign_class`.

## Limitações
Interface e PDF não vistos em navegador/aplicação hospedada; sem cronograma mensal (prazo de conversão só informativo); importação restrita a formulários do OS; alavancas são sensibilidades pontuais; relatório sem logotipo gráfico (identidade por cor/texto); recomendações dependem do responsável.
