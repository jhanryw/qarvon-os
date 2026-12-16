# Performance Monitor (Incremento 2)

## Fluxo
`meta-marketing-sync` → sincroniza → alertas de verba (existentes) → avaliação de performance → alertas → relatório diário.

## Regras
- Unidade avaliada: cliente × modelo × tipo de resultado × moeda. Base: conjuntos (`AD_SET`) pela meta de otimização. Total da conta: nível `AD_ACCOUNT` (nunca somado aos demais).
- Modelo de uma campanha: vínculo explícito; senão o único modelo do mesmo tipo na conta; senão o único do cliente.
- Custo = Σ investimento ÷ Σ resultados. Zero resultado → custo indisponível; métrica ausente → "indisponível".
- Janelas terminam em ontem, no fuso da conta: 1, 7, 30 dias e mês; cada uma contra o período anterior equivalente.
- Três comparações separadas: mercado, meta do cliente e histórico. A classificação usa 7 dias: meta, ou na falta dela mercado.
- Faixas padrão: mais de 10% melhor = acima; ±10% = dentro; 10–30% pior = abaixo; >30% = crítico. ROAS: invertido.
- Amostra mínima: 10 conversas, 10 leads, 5 compras. Gasto sem resultado: alerta a partir de 50 na moeda da conta. Tudo editável.
- Dados desatualizados: última sincronização sem sucesso, com mais de 24 h ou anterior ao fim de ontem. Não classifica nem resolve alertas.
- Referência de mercado: nunca fictícia, B2B da Qarvon ou em outra moeda.
- Relatório: a partir do horário configurado (08:00, fuso da organização). É imutável; incompleto ganha nova revisão quando os dados chegam. "Reavaliar" (ADMIN) cria revisão marcada.
- Referência própria: 30 dias, mínimo de 3 clientes distintos; informativa.

## Limites
Sem leads qualificados nem vendas confirmadas na sincronização; alcance/cliques aparecem só com investimento; status de campanha é o atual (também em reavaliações); o job precisa estar agendado.

## Implantação
Backup → aplicar `20261229100000_performance_monitor.sql` → publicar o código. Rollback: voltar o código primeiro e executar `rollback/20261229100000_performance_monitor.rollback.sql` (apaga modelos, vínculos, parâmetros e relatórios; resolve os alertas de performance ativos).

## Compatibilidade e voltas de versão

- O código `10b3133` funciona sobre o banco já migrado (a migration pode ser aplicada antes do deploy).
- Voltar só o código, mantendo a migration: resolva antes os alertas `PERFORMANCE_CRITICAL` e `SPEND_WITHOUT_RESULT`; a versão anterior os conta como desvio de orçamento no Cockpit (`update public.meta_marketing_alerts set resolved_at = greatest(now(), first_seen_at) where resolved_at is null and type in ('PERFORMANCE_CRITICAL','SPEND_WITHOUT_RESULT');`).
- Cliente com modelo de performance (mesmo desativado) não pode ser excluído definitivamente; arquive.
