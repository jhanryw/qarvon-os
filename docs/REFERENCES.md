# Qarvon OS — External References

Candidatas a referência/reaproveitamento parcial de código aberto — **não
são dependências obrigatórias**. Nenhuma foi instalada como dependência do
projeto. Clones completos ou parciais ficam em `references/` (fora do Git e
do Docker — ver `.gitignore`/`.dockerignore`), usados só para leitura/estudo
nesta sessão.

Antes de reaproveitar qualquer código de uma destas referências:

1. Confirmar que o repositório existe e está ativo
2. Verificar licença (compatível com uso interno/comercial)
3. Verificar manutenção e compatibilidade com a stack atual (Next.js 16 /
   React 19)
4. Identificar o(s) arquivo(s) específico(s) relevantes — nunca copiar o
   projeto completo
5. Avaliar dependências que o trecho copiado traria
6. Preservar atribuição exigida pela licença
7. Registrar a origem do código reaproveitado (comentário no arquivo +
   entrada em `docs/DECISIONS.md`)

Não instalar Airbyte, Atomic CRM ou Cal.com como serviços independentes —
priorizar código próprio existente.

## Meta Marketing API (Fase 2) — auditoria desta sessão

### 1. `meta/facebook-nodejs-business-sdk` (SDK oficial Node.js)

- **Commit analisado**: `46fb58375a4cc0858ab435e6a7cf23f9d03e2985` (branch
  `main`, 2026-11-19), clone shallow em `references/facebook-nodejs-business-sdk/`.
- **Licença**: Facebook Platform License (não é OSI; permite uso, cópia,
  modificação e distribuição "em conexão com os web services e APIs
  fornecidos pelo Facebook", sujeito à Facebook Platform Policy, exigindo
  manter o aviso de copyright). Compatível com o nosso uso (consumir a
  própria Graph API da Meta), mas **não** é uma licença permissiva genérica
  — por isso qualquer trecho copiado exige o aviso de copyright junto.
- **Arquivos relevantes**: `src/cursor.js` (paginação via `paging.next`),
  `src/http.js`/`src/api.js` (transporte via `axios`), `src/exceptions.js`
  (`FacebookRequestError`, parsing do corpo de erro `{error: {message,
  type, code, error_subcode, fbtrace_id}}`), `src/objects/` (~1000+ classes
  geradas automaticamente, uma por tipo de objeto do Graph API completo).
- **Funcionalidades avaliadas**: cobre o Graph API inteiro (campanhas,
  públicos customizados, criativos, lances, Business Manager, etc.) — nós
  precisamos de ~5 operações só leitura (contas, campanhas, conjuntos,
  anúncios, insights).
- **Dependências que a SDK traria**: `axios`, `capi-param-builder-nodejs`,
  `currency-codes`, `email-validator`, `iso-3166-1`, `js-sha256`,
  `mixwith` — 6 dependências de produção para uma superfície de uso muito
  menor que a oferecida.
- **Achado importante**: a SDK **não implementa** retry/backoff nem
  tratamento especial de rate limit — `exceptions.js` só normaliza o erro
  do Axios em `FacebookRequestError`, deixando toda a lógica de nova
  tentativa para quem a usa. Ou seja, adotar a SDK não nos pouparia a
  parte mais trabalhosa (retry/rate-limit/backoff) — teríamos a mesma
  implementação por cima da SDK, mais 6 dependências e um bundle com
  centenas de classes não utilizadas.
- **Decisão**: não usar a SDK oficial. Implementar cliente HTTP direto com
  `fetch` nativo (`lib/meta-marketing/client.ts`), sem dependência nova
  (`CLAUDE.md` §13/§17). Ver `docs/DECISIONS.md` Etapa D (continuação).
- **Código efetivamente reutilizado**: nenhum (decisão de não usar a SDK).
- **Código adaptado**: nenhum literal; o *formato* do erro do Graph API
  (`error.code`, `error.error_subcode`, `error.type`, `error.message`,
  `error.fbtrace_id`) documentado em `exceptions.js` foi usado como
  referência para `lib/meta-marketing/errors.ts` (conhecimento de formato,
  não código).

### 2. `airbytehq/airbyte` — connector `source-facebook-marketing`

- **Commit analisado**: `dc9e18d6671317c09aeef4c2e7fc627d007d7885` (branch
  `master`, 2026-12-03 — atualizado no dia anterior a esta auditoria),
  sparse checkout em
  `references/airbyte-sparse/airbyte-integrations/connectors/source-facebook-marketing/`
  (só este diretório do monorepo, não o Airbyte completo).
- **Licença**: Elastic License 2.0 (ELv2). Permite uso/cópia/modificação
  interna; proíbe oferecer o software a terceiros como serviço hospedado
  com a mesma funcionalidade substancial, e exige preservar avisos de
  licença/copyright em qualquer cópia distribuída a terceiros. Como o
  Qarvon OS é software proprietário de uso interno (nunca distribuído a
  terceiros), a ELv2 teoricamente permitiria cópia adaptada — mas copiar
  código ELv2 para dentro de um repositório proprietário arrisca herdar
  obrigações de licenciamento difíceis de rastrear no futuro.
  **Decisão**: usar só como estudo de padrão (arquitetura, nomes de campos,
  códigos de erro), nunca copiar/traduzir trechos literalmente. Nenhuma
  linha deste connector foi copiada para o Qarvon OS.
- **Arquivos relevantes** (Python, CDK da Airbyte):
  - `source_facebook_marketing/streams/common.py` — classificação de erros
    retryable vs. não-retryable e mensagens amigáveis por tipo de erro.
  - `source_facebook_marketing/streams/base_insight_streams.py` — padrão de
    "lookback window": a cada sync incremental, o cursor recua
    `insights_lookback_window` dias e resincroniza esse intervalo (dados de
    atribuição mudam retroativamente — exatamente o requisito do
    `docs/specs/03-meta-marketing.md` §4).
  - `source_facebook_marketing/streams/async_job.py` e
    `async_job_manager.py` — para contas grandes, a Marketing API expõe um
    modo assíncrono do endpoint `insights` (`POST` cria um "report run",
    `GET` consulta status até `Job Completed`, depois busca o resultado),
    em vez do `GET` síncrono simples. Há também um limitador de throttle
    próprio lendo o header `x-fb-ads-insights-throttle` antes de agendar
    novos jobs.
  - `source_facebook_marketing/schemas/*.json` — nomes de campo reais
    observados em produção para `ad_account` (inclui `account_status` como
    **inteiro**, não string), `campaigns`/`ad_sets`/`ads` (`status` e
    `effective_status` coexistem, ambos string) e `ads_insights` (101
    campos; usados para confirmar os nomes exatos que vamos consumir:
    `account_id`, `account_currency`, `campaign_id`, `campaign_name`,
    `adset_id`, `adset_name`, `ad_id`, `ad_name`, `date_start`,
    `date_stop`, `spend`, `impressions`, `clicks`, `reach`, `frequency`,
    `ctr`, `cpc`, `cpm`, `actions`, `action_values`).
  - `erd/discovered_catalog.json` — catálogo de exemplo gerado a partir de
    uma conta real, usado para confirmar que `"lead"` é um `action_type`
    literal retornado pela API (não um valor inventado).
- **Funcionalidades aproveitáveis identificadas** (como conhecimento de
  padrão, não código): conjunto de códigos de erro de rate limit do Graph
  API (`4, 17, 32, 613, 80000-80006, 80008`), código `2` = erro OAuth
  transitório (retry), código `104` = connection reset (retry), HTTP
  500/503 = retry, e a lista de mensagens que indicam erro de
  configuração não-retryable (token inválido, permissão faltante, range
  de datas > 37 meses). Também o limite de retenção de insights de 1123
  dias (~37 meses) e o padrão de "lookback window" para resincronizar
  dados recentes sujeitos a revisão de atribuição.
- **Código efetivamente reutilizado**: nenhum (licença ELv2 + linguagem
  diferente — ver decisão acima).
- **Código adaptado**: nenhum literal. Reimplementado em TypeScript, do
  zero, com base no conhecimento de padrão: `lib/meta-marketing/errors.ts`
  (classificação retryable/não-retryable dos mesmos códigos de erro) e
  `lib/meta-marketing/sync.ts` (padrão de lookback window para
  resincronização incremental).
- **Funcionalidades desenvolvidas internamente, não adaptadas do Airbyte**:
  o modo assíncrono de insights (`async_job.py`/`async_job_manager.py`) e
  o auto-throttle por header **não foram implementados** nesta sessão —
  decisão registrada em `docs/DECISIONS.md`: na escala de ~8 clientes, o
  `GET` síncrono em `/{id}/insights` com paginação simples é suficiente;
  o modo assíncrono e o throttle proativo são otimizações para contas
  muito grandes/alto volume, que adicionariam complexidade sem benefício
  demonstrado agora (`CLAUDE.md` §14/§17). Reavaliar se o volume real
  (quando o app Meta existir) mostrar necessidade.

### 3. `masgant99/nalarin-agentic-ads-studio`

- **Commit analisado**: `c500cc5a132142ff3de815bf6d15c50d490ea522` (branch
  `main`, 2026-09-05), clone shallow em
  `references/nalarin-agentic-ads-studio/`.
- **Licença**: MIT — compatível, sem restrição relevante.
- **Natureza real do projeto** (confirmada lendo o código, não só o nome):
  é uma ferramenta de geração e **criação/publicação** de anúncios via IA
  (pesquisa de concorrentes, geração de criativo com Gemini/Fal.ai,
  **criação** de campanha/conjunto/anúncio/criativo na Marketing API) —
  o oposto do nosso escopo (`docs/specs/03-meta-marketing.md` §1: só
  leitura, nunca criar/editar/pausar campanha). A maior parte do arquivo
  relevante (`backend/app/services/facebook_service.py`, 649 linhas) é
  `create_campaign`/`create_adset`/`create_ad`/`create_creative`/
  `upload_image`/`upload_video` — não aplicável a este módulo.
- **Arquivos relevantes** (ainda assim, Python + SDK oficial do Python,
  `facebook-business`, não o SDK Node avaliado no item 1):
  `backend/app/services/facebook_service.py` (`get_ad_accounts`,
  `get_campaigns`, `get_campaign_insights`), `backend/app/services/
  meta_ads_oauth.py` (fluxo OAuth), `backend/app/api/v1/facebook.py`.
- **Funcionalidades aproveitáveis identificadas**: padrão de normalização
  do prefixo `act_` no ID da conta (`if not account_id.startswith('act_'):
  account_id = f'act_{account_id}'`); seleção de campos de insights por
  objetivo de campanha; soma de conversões variando por
  `action_type` (`offsite_conversion.fb_pixel_purchase`, `purchase`,
  `lead`) — confirma que o `action_type` relevante varia por contexto e
  deve ser tratado como lista de candidatos, não um único valor fixo
  (mesma conclusão do item 2).
- **Código efetivamente reutilizado**: nenhum (linguagem diferente, e a
  maior parte do arquivo é funcionalidade de escrita fora do escopo).
- **Código adaptado**: nenhum literal; o padrão de prefixo `act_` e a
  lista de `action_type` candidatos por métrica foram usados como
  conhecimento de domínio em `lib/meta-marketing/normalize.ts` e
  `lib/meta-marketing/action-types.ts`.
- **Funcionalidades desenvolvidas internamente**: toda a leitura/
  normalização de insights do Qarvon OS é código novo — este repositório
  só confirmou nomenclatura de domínio (não forneceu base de código
  aplicável ao escopo read-only).

## Sincronização de dados — conclusão desta auditoria

`airbytehq/airbyte` permanece **não instalado como serviço** (`CLAUDE.md`
§13/§19, `docs/specs/03-meta-marketing.md` §4: sem infraestrutura de filas
complexa para ~8 clientes). Usado só como estudo de padrão (ver item 2).

## Componentes de interface

- `haydenbleasel/kibo` — candidato caso um componente complexo (ex.:
  combobox, data table) se mostre necessário e mais caro de construir à
  mão do que adaptar. Não avaliado em profundidade nesta sessão nem na
  anterior — nenhum componente desse tipo foi necessário até agora.

## Agendamento (Fase 5 — não implementado nesta sessão)

- `mustafahourani/freecal`, `omrajguru/when` — candidatos para a agenda
  pública (Fase 5). Avaliar quando a fase começar.

## CRM (referência apenas se necessário)

- `marmelab/atomic-crm` — o CRM do Qarvon OS já existe e é preservado
  (`docs/AUDIT.md`); esta referência só seria relevante para um padrão de
  UI específico, não para substituir a implementação atual.

## Contratos (Fase 6 — não auditado)

- Modelo de referência (Google Docs, uso interno da Qarvon) ainda não
  auditado. Não inventar cláusulas nem estrutura antes dessa auditoria
  (`docs/specs/07-contracts.md`).
