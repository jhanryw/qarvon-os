# Qarvon OS — Configuração do Google Calendar / Meet

Guia operacional para o proprietário ativar a integração de agenda
(`/configuracoes/agenda`). Cada usuário conecta sua própria conta Google
individualmente — não existe uma conta "da organização".

## 1. Criar o projeto e as credenciais OAuth no Google Cloud

1. Acessar https://console.cloud.google.com e criar (ou reaproveitar) um
   projeto para o Qarvon OS.
2. Em **APIs e serviços → Biblioteca**, ativar a **Google Calendar API**.
3. Em **APIs e serviços → Tela de consentimento OAuth**:
   - Tipo de usuário: **Interno** (se o Google Workspace da Qarvon
     permitir) — evita a etapa de verificação do Google, já que só
     usuários da própria organização vão conectar. Se não houver
     Workspace, usar **Externo** e manter o app em modo "Teste" com os
     e-mails da equipe na lista de testadores (não exige App Review para
     os escopos usados aqui).
4. Em **APIs e serviços → Credenciais**, criar uma credencial do tipo
   **ID do cliente OAuth** → "Aplicativo da Web".
5. Em **URIs de redirecionamento autorizados**, adicionar exatamente
   (confirmado em `app/api/google/oauth/callback/route.ts` e
   `lib/google/oauth.ts` — o valor é lido de `GOOGLE_OAUTH_REDIRECT_URI`,
   nunca derivado implicitamente):

   ```
   https://qarvon-qarvon-os.uxxkgy.easypanel.host/api/google/oauth/callback
   ```

6. Guardar o **Client ID** e o **Client Secret** gerados.

## 2. Escopos solicitados

A integração solicita exatamente (ver `GOOGLE_CALENDAR_SCOPES` em
`lib/google/oauth.ts`):

- `https://www.googleapis.com/auth/calendar.events` — criar, editar e
  cancelar eventos, e também consultar disponibilidade (FreeBusy já é
  coberto por este escopo; não é necessário `calendar.readonly` separado
  nem `calendar.settings`).
- `https://www.googleapis.com/auth/userinfo.email` — só para exibir qual
  conta Google está conectada a cada usuário.

Nenhum escopo mais amplo é solicitado (CLAUDE.md §5 — menor privilégio
possível).

### Notificação de convidados sem Resend

Como o Resend não foi contratado na V1 (decisão do proprietário,
`docs/DECISIONS.md`), a criação/atualização/cancelamento de evento
sempre envia `sendUpdates=all` para a API do Google Calendar
(`lib/google/calendar.ts`) — é a própria notificação nativa do Google
que avisa o convidado (lead, quando tem e-mail cadastrado) por e-mail,
sem depender de nenhum provedor próprio. Isso só funciona quando o
evento tem ao menos um `attendee` — reuniões puramente internas (sem
lead associado) não geram notificação por e-mail a ninguém, só aparecem
no calendário de quem está conectado.

## 3. Variáveis de ambiente no EasyPanel

| Variável | Valor |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | Client ID obtido no passo 1. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Client Secret obtido no passo 1. |
| `GOOGLE_OAUTH_REDIRECT_URI` | `https://qarvon-qarvon-os.uxxkgy.easypanel.host/api/google/oauth/callback` (exatamente o mesmo valor cadastrado no passo 1.5). |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Chave simétrica própria (não reaproveitar `META_TOKEN_ENCRYPTION_KEY`) — gerar com `openssl rand -base64 32`. Usada para cifrar o refresh token de cada usuário em `google_calendar_connections`. |

Essas quatro variáveis ausentes bloqueiam a integração para **toda** a
organização (não é por usuário) — é exatamente o que a tela
`/configuracoes/integracoes` e `/configuracoes/diagnostico` reportam como
"Google Calendar e Meet: não configurada".

## 4. Conectar cada usuário

1. Cada pessoa (ADMIN e demais usuários operacionais) acessa
   `/configuracoes/agenda` e clica em "Conectar Google Calendar" — isso
   chama `GET /api/google/oauth/start`, que redireciona ao Google com um
   `state` anti-CSRF guardado em cookie httpOnly de 10 minutos.
2. Após autorizar, o Google redireciona para o callback acima, que troca
   o `code` por tokens e grava a conexão (e-mail Google, refresh token
   cifrado, escopo concedido) via RPC `upsert_google_calendar_connection`.
3. `prompt=consent` está sempre presente na URL de autorização — garante
   que reconectar depois de uma revogação sempre devolve um novo refresh
   token (sem isso, o Google pode omitir o refresh token numa segunda
   autorização do mesmo usuário).

## 5. Disponibilidade comercial vs. agenda interna

- A agenda **pública/comercial** (link de agendamento enviado a leads)
  considera **somente a disponibilidade do responsável comercial**
  configurado em `commercial_availability_rules` — decisão já registrada
  em `docs/DECISIONS.md`, não alterada nesta etapa.
- A agenda **interna** (`/agenda`) continua consolidando os compromissos
  de toda a equipe que conectou o Google Calendar, cada um com seu
  próprio `google_calendar_connections.profile_id`.

## 6. Desconexão e revogação

- Se o usuário revogar o acesso diretamente no Google (ou remover o app
  em myaccount.google.com/permissions), a próxima tentativa de uso
  (criar/cancelar/reagendar evento, ou verificar disponibilidade) recebe
  `invalid_grant` do Google — `lib/google/oauth.ts` identifica esse caso
  especificamente (`GoogleAuthError.isInvalidGrant`) e o fluxo trata isso
  como "conexão revogada", nunca mascarando como erro genérico.
- `last_auth_error_at` em `google_calendar_connections` é atualizado
  nesse caso e aparece em `/configuracoes/diagnostico` e
  `/configuracoes/integracoes` como falha de autorização — a pessoa
  precisa reconectar manualmente em `/configuracoes/agenda`.

## 7. Roteiro de validação manual (VPS)

1. Confirmar as 4 variáveis no EasyPanel (passo 3) e redeploy.
2. Em `/configuracoes/integracoes`, confirmar que "Google Calendar e
   Meet" mudou de "Não configurada" para um estado com usuários
   conectados = 0.
3. Em `/configuracoes/agenda`, conectar o usuário ADMIN — confirmar
   redirecionamento ao Google, tela de consentimento mostrando os dois
   escopos do passo 2, e retorno bem-sucedido ao Qarvon OS.
4. Criar um compromisso com Google Meet pela agenda interna — confirmar
   que o evento aparece no Google Calendar real do usuário, com o link
   do Meet.
5. Cancelar e depois reagendar o mesmo compromisso — confirmar que o
   evento é removido/atualizado no Google Calendar real.
6. Revogar o acesso em myaccount.google.com/permissions e tentar criar
   um novo evento — confirmar que o sistema reporta a conexão como
   inválida (não um erro genérico) e orienta a reconectar.
7. Repetir a conexão (passo 3) para os outros dois usuários operacionais.
8. Testar o fluxo de agendamento público (link comercial) e confirmar
   que ele respeita apenas a disponibilidade do responsável comercial,
   mesmo com os três usuários conectados.

Esta integração não foi validada em produção até confirmação do
proprietário nos passos acima.
