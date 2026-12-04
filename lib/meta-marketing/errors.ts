import { AppError } from "@/lib/errors";

// Formato de erro do Graph API, confirmado em src/exceptions.js do SDK
// oficial e usado da mesma forma por lib/integrations/meta/capi.ts
// (docs/REFERENCES.md): { error: { message, type, code, error_subcode,
// fbtrace_id } }.
export interface GraphApiErrorBody {
  message: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
}

export class MetaApiError extends Error {
  readonly httpStatus: number;
  readonly graphError: GraphApiErrorBody | null;

  constructor(httpStatus: number, graphError: GraphApiErrorBody | null, fallbackMessage: string) {
    super(graphError?.message ?? fallbackMessage);
    this.name = "MetaApiError";
    this.httpStatus = httpStatus;
    this.graphError = graphError;
  }
}

// Códigos de rate limit do Graph API (docs/REFERENCES.md item 2 — lista
// confirmada contra o connector source-facebook-marketing do Airbyte,
// commit dc9e18d6671317c09aeef4c2e7fc627d007d7885, não inventada).
const RATE_LIMIT_ERROR_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006, 80008]);
// Erro OAuth transitório — retentável (não é token inválido).
const TEMPORARY_OAUTH_ERROR_CODE = 2;
// Reset de conexão — retentável.
const CONNECTION_RESET_ERROR_CODE = 104;
// Token inválido/expirado — nunca retentável, exige reautenticação.
const INVALID_TOKEN_ERROR_CODE = 190;

function isRetryableHttpStatus(status: number): boolean {
  return status === 500 || status === 502 || status === 503 || status === 504;
}

export function isRetryableMetaError(error: MetaApiError): boolean {
  if (isRetryableHttpStatus(error.httpStatus)) return true;
  const code = error.graphError?.code;
  if (code == null) return false;
  if (RATE_LIMIT_ERROR_CODES.has(code)) return true;
  if (code === TEMPORARY_OAUTH_ERROR_CODE) return true;
  if (code === CONNECTION_RESET_ERROR_CODE) return true;
  return false;
}

export function isRateLimitError(error: MetaApiError): boolean {
  const code = error.graphError?.code;
  return code != null && RATE_LIMIT_ERROR_CODES.has(code);
}

export function isAuthError(error: MetaApiError): boolean {
  return error.graphError?.code === INVALID_TOKEN_ERROR_CODE || error.graphError?.type === "OAuthException";
}

// Converte um MetaApiError (ou erro de rede/timeout) na AppError que a
// camada de sincronização/UI consome — nunca propaga o erro cru do Graph
// API para fora de lib/meta-marketing (docs/SECURITY.md: nunca logar
// token, mas a mensagem de erro em si não carrega o token).
export function toAppError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof MetaApiError) {
    if (isAuthError(error)) {
      return new AppError(
        "META_AUTH_ERROR",
        "Token de acesso à Meta Marketing API inválido ou expirado — reautentique a integração.",
        error,
      );
    }
    if (error.graphError?.message?.toLowerCase().includes("permission")) {
      return new AppError(
        "META_PERMISSION_ERROR",
        "Credenciais sem permissão suficiente para esta operação na Meta Marketing API.",
        error,
      );
    }
    if (isRateLimitError(error)) {
      return new AppError(
        "META_RATE_LIMITED",
        "Limite de requisições da Meta Marketing API atingido — tente novamente em alguns minutos.",
        error,
      );
    }
    return new AppError("META_API_ERROR", error.message || fallbackMessage, error);
  }
  if (error instanceof Error && error.name === "AbortError") {
    return new AppError("META_API_ERROR", "Tempo limite excedido ao chamar a Meta Marketing API.", error);
  }
  return new AppError("META_API_ERROR", fallbackMessage, error);
}
