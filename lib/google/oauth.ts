import "server-only";

// Cliente OAuth2 do Google via fetch nativo — mesma decisão já tomada para
// a Meta Marketing API (docs/REFERENCES.md, docs/DECISIONS.md): nenhuma
// SDK oficial (`googleapis`) instalada para uma superfície pequena de uso
// (troca de code por token, refresh, uma chamada de freebusy e CRUD de
// evento) — CLAUDE.md §13/§17.

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";

// Escopo mínimo necessário: criar/editar eventos e consultar
// disponibilidade (freebusy já está incluído em calendar.events — não
// precisa de calendar.readonly separado). Nunca calendar.settings ou
// outro escopo mais amplo do que o uso real (CLAUDE.md §5).
export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events", // eventos, participantes, convites (sendUpdates), Meet, cancelar/remarcar
  "https://www.googleapis.com/auth/calendar.freebusy", // freebusy.query sem ler detalhes de eventos
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} não configurado`);
  }
  return value;
}

// Origem pública confiável para montar redirecionamentos absolutos nas
// rotas de callback — nunca request.url/request.nextUrl.origin (atrás de
// um proxy reverso como o do EasyPanel, o processo Next.js só vê o
// hostname interno do container, ex. 0.0.0.0:3000, nunca o domínio
// público) e nunca o header Host/X-Forwarded-Host (controlado pelo
// cliente, não é uma fonte confiável de origem). GOOGLE_OAUTH_REDIRECT_URI
// já precisa ser o domínio público exato cadastrado no Google Cloud
// Console — reaproveitar essa mesma variável para a origem é a única
// fonte já configurada e verificada que não depende de confiar em nada
// vindo da requisição.
export function getPublicAppOrigin(): string {
  const redirectUri = requireEnv("GOOGLE_OAUTH_REDIRECT_URI");
  return new URL(redirectUri).origin;
}

export function buildGoogleAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: requireEnv("GOOGLE_OAUTH_CLIENT_ID"),
    redirect_uri: requireEnv("GOOGLE_OAUTH_REDIRECT_URI"),
    response_type: "code",
    scope: GOOGLE_CALENDAR_SCOPES,
    access_type: "offline",
    // prompt=consent força o Google a devolver refresh_token mesmo que o
    // usuário já tenha autorizado este app antes (sem isso, uma
    // reconexão depois de revogar o acesso pode não devolver um novo
    // refresh_token) — necessário para "reconectar" funcionar de fato.
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  token_type: string;
  id_token?: string;
}

export class GoogleAuthError extends Error {
  readonly isInvalidGrant: boolean;
  constructor(message: string, isInvalidGrant: boolean) {
    super(message);
    this.name = "GoogleAuthError";
    this.isInvalidGrant = isInvalidGrant;
  }
}

async function postForm(body: Record<string, string>): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });

  if (!response.ok) {
    const text = await response.text();
    let errorCode: string | undefined;
    try {
      errorCode = (JSON.parse(text) as { error?: string }).error;
    } catch {
      // Corpo não-JSON — segue sem errorCode, mensagem genérica abaixo.
    }
    throw new GoogleAuthError(
      `Falha ao obter token do Google (${response.status}): ${text}`,
      errorCode === "invalid_grant",
    );
  }

  return (await response.json()) as GoogleTokenResponse;
}

export async function exchangeGoogleAuthCode(code: string): Promise<GoogleTokenResponse> {
  return postForm({
    code,
    client_id: requireEnv("GOOGLE_OAUTH_CLIENT_ID"),
    client_secret: requireEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
    redirect_uri: requireEnv("GOOGLE_OAUTH_REDIRECT_URI"),
    grant_type: "authorization_code",
  });
}

// Access token é sempre obtido on-demand a partir do refresh_token — nunca
// cacheado no banco (ver nota em
// 20261206120000_create_google_calendar_connections.sql). Dura ~1h, então
// cada chamada à API do Google nesta sessão de request faz uma troca
// própria; aceitável na escala atual (poucas chamadas por request, nunca
// em loop apertado) — CLAUDE.md §14.
export async function refreshGoogleAccessToken(refreshToken: string): Promise<string> {
  const result = await postForm({
    refresh_token: refreshToken,
    client_id: requireEnv("GOOGLE_OAUTH_CLIENT_ID"),
    client_secret: requireEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
    grant_type: "refresh_token",
  });
  return result.access_token;
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string | null> {
  const response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { email?: string };
  return data.email ?? null;
}
