import { randomUUID } from "node:crypto";
import type { AppErrorCode } from "@/lib/errors";
import { MetaApiError } from "@/lib/meta-marketing/errors";

export type MetaMarketingStage =
  | "validation"
  | "env_check"
  | "rpc"
  | "decrypt"
  | "persistence"
  | "meta_api"
  | "action";

export type MetaMarketingErrorCategory =
  | "validation"
  | "configuration"
  | "authorization"
  | "encryption"
  | "persistence"
  | "meta_api";

export interface MetaMarketingEnvPresence {
  hasMetaTokenEncryptionKey: boolean;
  hasSupabaseUrl: boolean;
  hasSupabaseAnonKey: boolean;
  hasSupabaseServiceRoleKey: boolean;
  hasMetaMarketingSyncSecret: boolean;
}

export interface MetaMarketingLogPayload {
  correlationId: string;
  stage: MetaMarketingStage;
  operation: string;
  rpc?: string;
  category: MetaMarketingErrorCategory;
  pgCode?: string | null;
  metaHttpStatus?: number;
  metaErrorCode?: number;
  metaErrorType?: string;
  fbtraceId?: string;
  sanitizedMessage: string;
  env: MetaMarketingEnvPresence;
}

export function createCorrelationId(): string {
  return randomUUID().slice(0, 8);
}

export function getMetaMarketingEnvPresence(): MetaMarketingEnvPresence {
  return {
    hasMetaTokenEncryptionKey: Boolean(process.env.META_TOKEN_ENCRYPTION_KEY?.trim()),
    hasSupabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()),
    hasSupabaseAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()),
    hasSupabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    hasMetaMarketingSyncSecret: Boolean(process.env.META_MARKETING_SYNC_SECRET?.trim()),
  };
}

// Redige qualquer padrão que possa carregar segredos (query string de
// access_token, Bearer headers, JWTs ou tokens longos da Meta).
export function sanitizeLogMessage(raw: string): string {
  return raw
    .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .replace(/\bEAA[A-Za-z0-9]{12,}\b/g, "[REDACTED_META_TOKEN]")
    .replace(/(p_encryption_key|p_access_token)\s*[:=]\s*[^\s,}]+/gi, "$1=[REDACTED]");
}

export function logMetaMarketingFailure(input: {
  correlationId: string;
  stage: MetaMarketingStage;
  operation: string;
  rpc?: string;
  category: MetaMarketingErrorCategory;
  pgCode?: string | null;
  rawMessage: string;
  cause?: unknown;
}): void {
  const payload: MetaMarketingLogPayload = {
    correlationId: input.correlationId,
    stage: input.stage,
    operation: input.operation,
    ...(input.rpc ? { rpc: input.rpc } : {}),
    category: input.category,
    pgCode: input.pgCode ?? null,
    sanitizedMessage: sanitizeLogMessage(input.rawMessage),
    env: getMetaMarketingEnvPresence(),
  };

  if (input.cause instanceof MetaApiError) {
    payload.metaHttpStatus = input.cause.httpStatus;
    payload.metaErrorCode = input.cause.graphError?.code;
    payload.metaErrorType = input.cause.graphError?.type;
    payload.fbtraceId = input.cause.graphError?.fbtrace_id;
  }

  console.error("[meta-marketing:error]", payload);
}

export interface ClassifiedDbError {
  code: AppErrorCode;
  category: MetaMarketingErrorCategory;
  safeMessage: string;
  pgCode: string | null;
}

export function classifyMetaMarketingDbError(error: {
  code?: string | null;
  message?: string | null;
}): ClassifiedDbError {
  const pgCode = error.code ?? null;
  const message = error.message ?? "";

  if (message === "QARVON_NO_ACCESS" || pgCode === "42501") {
    return {
      code: "NO_ACCESS",
      category: "authorization",
      safeMessage: "Só administradores podem configurar a integração da Meta Marketing API.",
      pgCode,
    };
  }

  if (message === "QARVON_META_MARKETING_CREDENTIALS_REQUIRED") {
    return {
      code: "VALIDATION_ERROR",
      category: "validation",
      safeMessage: "Informe um Access Token válido antes de ativar a integração.",
      pgCode,
    };
  }

  if (message === "QARVON_INVALID_INPUT") {
    return {
      code: "VALIDATION_ERROR",
      category: "validation",
      safeMessage: "Dados inválidos para configurar a integração da Meta Marketing API.",
      pgCode,
    };
  }

  if (pgCode === "42883" || /pgp_sym_(encrypt|decrypt)/i.test(message)) {
    return {
      code: "ENCRYPTION_ERROR",
      category: "encryption",
      safeMessage:
        "Falha de criptografia no banco de dados (função pgcrypto indisponível no schema esperado). Aplique a migration corretiva e tente novamente.",
      pgCode,
    };
  }

  if (/wrong key or corrupt data/i.test(message)) {
    return {
      code: "ENCRYPTION_ERROR",
      category: "encryption",
      safeMessage:
        "Não foi possível decifrar o token com a META_TOKEN_ENCRYPTION_KEY atual. Verifique a chave configurada ou salve o token novamente.",
      pgCode,
    };
  }

  if (pgCode === "PGRST202" || pgCode === "42P01") {
    return {
      code: "CONFIGURATION_ERROR",
      category: "configuration",
      safeMessage: "Estrutura de banco ausente (migration pendente) ou cache de esquema do PostgREST desatualizado. Se a migration já foi aplicada, execute no SQL Editor: notify pgrst, 'reload schema';",
      pgCode,
    };
  }

  return {
    code: "DATABASE_ERROR",
    category: "persistence",
    safeMessage: "Erro de persistência no banco de dados ao processar a configuração da Meta Marketing API.",
    pgCode,
  };
}
