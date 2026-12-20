import { AppError, type AppErrorCode } from "@/lib/errors";
import { createCorrelationId, logMetaMarketingFailure } from "@/lib/meta-marketing/observability";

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
  // 0 = falha de rede (DNS/conexão/reset) — transitória, tenta de novo com backoff
  return status === 0 || status === 500 || status === 502 || status === 503 || status === 504;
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

// HTTP 404/400 com um `graphError` indicando que o objeto (conta/campanha/
// conjunto/anúncio) não existe ou não é acessível por este token — nunca
// confundido com erro de permissão (código 10/200, mensagem contém
// "permission") nem com validação de parâmetro genérica (docs/specs/
// 03-meta-marketing.md: "conta de anúncio inacessível" é um motivo
// distinto de falha, etapa 2 do pedido do proprietário). Código 100 com
// subcódigo 33 é "objeto não existe ou sem acesso" (confirmado contra o
// catálogo de erros do Graph API referenciado em docs/REFERENCES.md).
const OBJECT_NOT_ACCESSIBLE_SUBCODE = 33;

function isAccountInaccessibleError(error: MetaApiError): boolean {
  if (error.httpStatus === 404) return true;
  return error.graphError?.code === 100 && error.graphError?.error_subcode === OBJECT_NOT_ACCESSIBLE_SUBCODE;
}

// Converte um MetaApiError (ou erro de rede/timeout) na AppError que a
// camada de sincronização/UI consome — nunca propaga o erro cru do Graph
// API para fora de lib/meta-marketing (docs/SECURITY.md: nunca logar
// token, mas a mensagem de erro em si não carrega o token). Sempre gera
// um correlationId e registra um log estruturado (lib/meta-marketing/
// observability.ts) ANTES de devolver a AppError amigável — etapa 2 do
// pedido do proprietário ("eliminar mensagens genéricas que impossibilitam
// identificar problemas operacionais"; antes desta correção, erros vindos
// diretamente da Meta API (ao contrário dos erros de RPC/Supabase em
// lib/meta-marketing/integration.ts) não geravam correlationId nem log
// estruturado — a UI então caía na mensagem totalmente genérica, sem
// referência, exatamente o sintoma relatado pelo proprietário.
export function toAppError(error: unknown, fallbackMessage: string, operation = "meta_api_call"): AppError {
  const correlationId = createCorrelationId();

  function logAndReturn(code: AppErrorCode, message: string): AppError {
    logMetaMarketingFailure({
      correlationId,
      stage: "meta_api",
      operation,
      category: "meta_api",
      pgCode: null,
      rawMessage: error instanceof Error ? error.message : String(error),
      cause: error,
    });
    return new AppError(code, message, error, correlationId);
  }

  if (error instanceof MetaApiError) {
    if (isAuthError(error)) {
      return logAndReturn(
        "META_AUTH_ERROR",
        "Token de acesso à Meta Marketing API inválido ou expirado — reautentique a integração.",
      );
    }
    if (error.graphError?.message?.toLowerCase().includes("permission")) {
      return logAndReturn(
        "META_PERMISSION_ERROR",
        "Credenciais sem permissão suficiente para esta operação na Meta Marketing API.",
      );
    }
    if (isRateLimitError(error)) {
      return logAndReturn(
        "META_RATE_LIMITED",
        "Limite de requisições da Meta Marketing API atingido — tente novamente em alguns minutos.",
      );
    }
    if (isAccountInaccessibleError(error)) {
      return logAndReturn(
        "META_API_ERROR",
        "Conta de anúncio, campanha ou outro objeto não encontrado ou não acessível com este token na Meta.",
      );
    }
    return logAndReturn("META_API_ERROR", error.message || fallbackMessage);
  }
  if (error instanceof Error && error.name === "AbortError") {
    return logAndReturn("META_API_ERROR", "Tempo limite excedido ao chamar a Meta Marketing API.");
  }
  return logAndReturn("META_API_ERROR", fallbackMessage);
}

/** A Meta recusou/estourou por volume (code 1 "reduce the amount of data", HTTP 500 genérico): dividir o intervalo resolve. */
export function isTooMuchDataError(error: unknown): boolean {
  if (error instanceof Error && error.name === "AbortError") return true;
  if (!(error instanceof MetaApiError)) return false;
  return error.graphError?.code === 1 || /reduce the amount of data/i.test(error.message);
}
