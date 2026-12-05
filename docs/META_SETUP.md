# Qarvon OS — Configuração da Meta Marketing API

Guia operacional para ativar a integração real (hoje só implementada
contra fixtures/mocks, ver `docs/PROGRESS.md`). Não confundir com a Meta
**Conversions API** (`/configuracoes/integracoes/meta`) — são dois apps/
tokens independentes, documentados separadamente.

## 1. Criar o app no Meta for Developers

1. Acessar https://developers.facebook.com/apps e criar um app do tipo
   **"Business"**.
2. Associar o app ao Business Manager da Qarvon (ou do cliente, se a
   conta de anúncio pertencer a ele — decidir caso a caso).
3. Em "Adicionar produtos", adicionar **Marketing API**.

Não é necessário publicar o app nem passar por App Review para uso
interno com um usuário de sistema (system user) do próprio Business
Manager — App Review só é exigido para acessar dados de contas/usuários
fora do seu Business Manager.

## 2. Permissões

| Permissão | Obrigatória? | Motivo | Revisão da Meta? |
|---|---|---|---|
| `ads_read` | **Sim** | Leitura de contas, campanhas, conjuntos, anúncios e insights — único escopo que esta integração usa. | Não, para ativos do próprio Business Manager. |
| `business_management` | Opcional | Necessária só se o usuário de sistema precisar listar/gerenciar ativos (contas de anúncio) do Business Manager via API, em vez de vincular manualmente cada conta ao system user na UI do Business Manager. | Não, para ativos do próprio Business Manager. |
| `ads_management` | **Nunca solicitar** | Esta integração é só leitura (`docs/specs/03-meta-marketing.md` §2) — o ERP nunca cria, edita ou pausa campanhas. | — |

Nunca solicitar permissões de escrita (`ads_management`,
`business_management` com escopo de edição) "por garantia" — CLAUDE.md
§5, menor privilégio possível.

## 3. Criar e configurar o usuário de sistema (system user)

1. No Business Manager → Configurações do negócio → Usuários → Usuários
   do sistema, criar um usuário de sistema com papel **Admin** (ou
   "Funcionário", se o Business Manager permitir escopo mais restrito por
   ativo).
2. Em "Adicionar ativos", vincular as contas de anúncio que o Qarvon OS
   vai espelhar (uma ou várias — cada conta vinculada aqui precisa
   também ser vinculada a um cliente dentro do Qarvon OS depois, na tela
   de configuração).
3. Gerar um token de acesso para o usuário de sistema:
   - Escopo: `ads_read` (e `business_management`, se decidido no passo 2
     da tabela acima).
   - Validade: tokens de usuário de sistema não expiram por padrão — não
     é necessário implementar refresh automático nesta fase (decisão
     registrada em `docs/DECISIONS.md`, revisar se a Meta mudar essa
     política).
4. Copiar o token gerado — ele só é exibido uma vez pela interface da
   Meta.

## 4. Configurar no Qarvon OS

Toda a configuração é por organização (multi-tenant) e feita pela UI —
**não existe variável de ambiente para o token ou a versão da API**,
diferente da Conversions API (que usa processo único por deploy, mas
token por-organização na mesma tabela). Isso é intencional: cada
organização pode ter seu próprio app/token.

1. Acessar **Configurações → Integrações → Meta Marketing API**
   (`/configuracoes/integracoes/meta-marketing`), como ADMIN.
2. Preencher:
   - **Versão da API**: a versão estável mais recente no momento (ex.:
     `v24.0`) — nunca usar uma versão em beta/depreciada. Consultar
     https://developers.facebook.com/docs/graph-api/changelog antes de
     trocar uma versão já em uso (mudanças de breaking change são raras,
     mas existem).
   - **Access Token**: o token do usuário de sistema gerado no passo 3.
   - **Integração ativa**: marcar só depois de confirmar o token (ver
     passo 5).
3. Salvar. O token é cifrado em repouso (`pgcrypto`, mesma estrutura da
   Conversions API — `docs/DECISIONS.md`) e nunca é reexibido pela UI.

Pré-requisito de ambiente: a variável `META_TOKEN_ENCRYPTION_KEY` (já
usada pela Conversions API, ver `.env.example`) precisa estar configurada
no processo Next.js — sem ela, salvar um token novo ou decifrar um
existente falha com um erro explícito (nunca silenciosamente).

## 4.1 Troubleshooting: "Não foi possível completar a operação" ao salvar

Se o passo 3 (Salvar) falhar com essa mensagem genérica, a causa real fica
registrada no log do servidor (`console.error("[meta-marketing:error]", ...)`,
nunca no token/segredo) com um `correlationId` de 8 caracteres — a própria
UI mostra esse id entre parênteses (`ref: ...`) para cruzar com o log.
Causas já identificadas:

- **`category: "encryption"`, `pgCode: "42883"`** — confirmado nesta
  instância (`scripts/diagnostics/meta-marketing-check.sql`, consultas 3
  e 4): a extensão `pgcrypto` está instalada no schema `extensions`
  (padrão do Supabase self-hosted), não em `public`, e as RPCs chamavam
  `public.pgp_sym_encrypt`/`public.pgp_sym_decrypt` (schema errado).
  Corrigido pela migration `20261207140000_fix_meta_marketing_pgcrypto_search_path.sql`,
  que só troca a qualificação para `extensions.pgp_sym_encrypt`/
  `extensions.pgp_sym_decrypt` — `search_path = ''` continua vazio nas
  três funções (preserva o isolamento original, não foi ampliado).
  Exige que o proprietário execute essa migration manualmente
  (CLAUDE.md §0/§4) **colando o arquivo inteiro de uma vez** no SQL
  Editor (ou via `psql -f`) — se só uma linha/trecho for executado por
  engano (ex.: cursor dentro do corpo da função + "executar instrução
  atual"), o editor pode interpretar incorretamente os limites da
  instrução dentro do bloco `$$...$$` e devolver `syntax error at or
  near "perform"`, que não é um erro do arquivo em si.
- **`category: "configuration"`** — `META_TOKEN_ENCRYPTION_KEY` ausente no
  processo (EasyPanel). Conferir a variável nas env vars do serviço.
- **`category: "encryption"` com mensagem "wrong key or corrupt data"** —
  o token foi cifrado com uma `META_TOKEN_ENCRYPTION_KEY` diferente da
  atual (chave trocada após o último save). Salvar o token novamente.
- **`category: "authorization"`** — o usuário autenticado não é ADMIN da
  organização.

Ver `docs/DECISIONS.md` para o registro completo da investigação e
`scripts/diagnostics/meta-marketing-check.sql` para consultas somente
leitura que o proprietário pode rodar no Supabase para confirmar a causa
antes de reportar.

## 5. Validar a conexão

1. Na mesma tela, clicar em **"Buscar contas na Meta"**.
2. Se o token for válido e tiver `ads_read` nas contas esperadas, as
   contas vinculadas ao usuário de sistema aparecem na tabela (ainda sem
   cliente vinculado).
3. Se aparecer um erro:
   - **Token rejeitado (auth)**: token expirado, revogado, ou copiado
     incorretamente — gerar um novo no passo 3.
   - **Erro de permissão**: o usuário de sistema não tem `ads_read` nessa
     conta, ou a conta não foi vinculada ao usuário de sistema no passo
     3.2.
   - **Rate limit**: a Meta limitou temporariamente as requisições —
     esperar alguns minutos e tentar novamente.

## 6. Vincular contas de anúncio a clientes

Para cada conta descoberta, selecionar o cliente correspondente (cadastro
já existente em `/clientes`) e clicar em "Vincular". Uma conta só aparece
no dashboard individual (`/trafego-pago/[cliente]`) depois de vinculada.

## 7. Primeira sincronização

Depois de vincular pelo menos uma conta, usar o botão **"Sincronizar
agora"** na mesma tela (ou no dashboard individual do cliente). Isso
executa `runIncrementalSync` (`lib/meta-marketing/sync.ts`): sincroniza a
hierarquia (campanhas → conjuntos → anúncios) e as métricas diárias dos
últimos `ATTRIBUTION_LOOKBACK_DAYS` (28) dias — suficiente para validar
que a conexão está funcionando ponta a ponta.

Para trazer histórico anterior a isso, seria necessário chamar
`runHistoricalImport` (já implementado e testado, mas sem botão na UI
nesta sessão — pendência registrada em `docs/PROGRESS.md`, pode ser
executado manualmente via um script/console administrativo enquanto não
houver UI dedicada).

## 8. Execução periódica

`POST /api/jobs/meta-marketing-sync` (autenticado por
`META_MARKETING_SYNC_SECRET`, varre todas as organizações via
`listAllAdAccountsDueForSync`) é o endpoint que um agendador externo (ex.:
"Cron Jobs" do EasyPanel) chama periodicamente — ~1h por padrão,
configurável via `META_MARKETING_SYNC_INTERVAL_MINUTES`. O endpoint em si
não agenda nada: ver `docs/DEPLOY_CHECKLIST.md` para o passo a passo
completo de configuração no EasyPanel. Até essa configuração existir, a
sincronização continua funcionando normalmente de forma manual (botão
"Sincronizar agora").

## 9. Roteiro de validação manual na VPS (após uma correção)

Executar na aplicação hospedada pelo EasyPanel (nunca em localhost contra
o banco de produção — CLAUDE.md §0), nesta ordem:

1. Salvar a configuração (versão da API, token, "Integração ativa") e
   confirmar que a tela passa a mostrar o token como configurado (sem
   erro genérico).
2. Recarregar a página e confirmar que o estado "configurado" persiste
   (não é só otimismo de UI).
3. Clicar em "Buscar contas na Meta" e confirmar que a(s) conta(s)
   esperada(s) aparecem na tabela.
4. Vincular uma conta de anúncio a um cliente existente.
5. Clicar em "Sincronizar agora" para essa conta.
6. Conferir em `/trafego-pago/[cliente]` se campanhas, conjuntos e
   anúncios aparecem.
7. Conferir se as métricas diárias importadas aparecem no dashboard.
8. Comparar pelo menos um dia de métricas com o Gerenciador de Anúncios
   da Meta (mesma conta, mesmo intervalo) — gasto, impressões, cliques.
9. Confirmar que relatórios semanais e alertas (se já configurados) não
   quebraram com a nova sincronização.
10. Configurar o agendador periódico (`POST /api/jobs/meta-marketing-sync`)
    no EasyPanel, conforme `docs/DEPLOY_CHECKLIST.md`.

A integração é só leitura: nenhum desses passos deve criar, editar ou
pausar campanhas/conjuntos/anúncios na Meta.
