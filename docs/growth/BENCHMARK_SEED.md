# Carga inicial de referências (Incremento 6)

Migration `20270101100000_growth_benchmark_seed.sql`: 1452 linhas, 208 nichos, base externa v1 de 16/12/2026.

## Natureza dos dados
Premissas de planejamento, **não médias de mercado**: `MANUAL_ASSUMPTION`, confiança baixa, aproximação, sem aprovação pública.
`value` é a projeção conservadora; `suggested_target` é a meta operacional sugerida (informativa, nunca aplicada sozinha).

## Regras
- Só insere. Pula o que já foi carregado (mesmo editado ou arquivado) e a combinação nicho + métrica + plataforma + tipo de conversão que já tenha referência própria.
- Seleção: fictício por último; depois vigente; depois qualquer referência cadastrada ou revisada antes da carga intocada.
- Hipótese (premissa manual ou aproximação) não classifica como crítico nem gera alerta de desempenho. Crítico exige meta do cliente ou referência validada. Gasto sem resultado e verba não mudam.
- Calculadora: "Canal de conversão" (WhatsApp, formulário, site) quando houver mais de um.

## Implantação (a ordem importa)
1. Publicar o código. A versão anterior lê no máximo 1000 referências e trataria as hipóteses como mercado, podendo gerar alertas críticos.
2. Backup.
3. SQL Editor: executar o arquivo inteiro de uma vez. Com mais de uma organização, colocar antes, na mesma execução: `set qarvon.seed_org = '<uuid>';`
4. Conferir o aviso `seed v1: 1452 no arquivo, N inseridas, ...` e:
```sql
select count(distinct niche) nichos, count(*) total, count(*) filter (where public_approved) publicas
  from growth_benchmarks where import_key like 'seed|v1|%';
```
Sem referências anteriores: 208, 1452, 0.
5. Testar a calculadora com alguns nichos e os modelos de cada cliente.

Não importar os CSVs também pela tela: a carga já os contém.

## Rollback
`rollback/20270101100000_growth_benchmark_seed.rollback.sql` remove só o que ninguém tocou; editadas, aprovadas, arquivadas ou ligadas a um modelo permanecem, assim como a coluna nova. Reaplicar depois recoloca apenas o removido.
Referência apagada pela tela volta se a migration for executada de novo; para tirar de uso, arquive.

## Limitações
- Meta + Google usa uma única taxa de conversão (a do Meta) para o total.
- Não há alerta crítico por histórico do cliente.
- A biblioteca exibe 200 linhas por vez; use a busca. A exportação inclui todas.
