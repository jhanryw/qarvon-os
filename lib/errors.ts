export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "NO_ACCESS"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "DUPLICATE_WHATSAPP"
  | "INVALID_OWNER"
  | "INVALID_LEAD_SOURCE"
  | "NO_DEFAULT_PIPELINE"
  | "STAGE_PROTECTED"
  | "REASSIGN_STAGE_REQUIRED"
  | "DEAL_VALUE_REQUIRED"
  | "SYNC_ALREADY_RUNNING"
  | "META_NOT_CONFIGURED"
  | "META_AUTH_ERROR"
  | "META_PERMISSION_ERROR"
  | "META_RATE_LIMITED"
  | "META_API_ERROR"
  | "BUDGET_PERIOD_OVERLAP"
  | "BUDGET_PERIOD_MIXED_CURRENCY"
  | "STAGE_INACTIVE"
  | "LEAD_NOT_LOST"
  | "INVALID_CREDENTIAL"
  | "CLIENT_MATCH_AMBIGUOUS"
  | "APPOINTMENT_CONFLICT"
  | "BOOKING_LINK_INVALID"
  | "BOOKING_SLOT_UNAVAILABLE"
  | "GOOGLE_NOT_CONNECTED"
  | "CONFIGURATION_ERROR"
  | "ENCRYPTION_ERROR"
  | "LAST_ADMIN_PROTECTED"
  | "PAYMENT_EXCEEDS_AMOUNT"
  | "RECEIVABLE_CANCELLED"
  | "PAYABLE_CANCELLED"
  | "PAYMENT_ALREADY_REVERSED"
  | "HAS_DEPENDENCIES"
  | "ACCOUNT_INACTIVE"
  | "FORBIDDEN"
  | "INTERNAL_CLIENT"
  | "CLIENT_HAS_COMMERCIAL_HISTORY"
  | "DATABASE_ERROR";

// Erro de aplicação com código estável para a UI decidir como reagir.
// `message` é sempre seguro para exibir; `cause` guarda o erro original
// (ex.: PostgrestError) só para log/debug server-side — nunca deve ser
// serializado de volta para o client.
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly cause?: unknown;
  readonly correlationId?: string;

  constructor(code: AppErrorCode, message: string, cause?: unknown, correlationId?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.cause = cause;
    this.correlationId = correlationId;
  }
}

// Marcadores QARVON_* vêm da mensagem da exceção Postgres (raise_qarvon_error
// define message = o próprio marcador) — as RPCs transacionais (M2.2+)
// levantam esses marcadores em vez de mensagens humanas, para o TypeScript
// nunca precisar parsear texto que pode mudar de redação. Um marcador não
// mapeado aqui vira DATABASE_ERROR (genérico, nunca expõe SQL cru).
const QARVON_ERROR_CODE_MAP: Record<string, AppErrorCode> = {
  QARVON_NO_ACCESS: "NO_ACCESS",
  QARVON_INVALID_INPUT: "VALIDATION_ERROR",
  QARVON_INVALID_OWNER: "INVALID_OWNER",
  QARVON_INVALID_LEAD_SOURCE: "INVALID_LEAD_SOURCE",
  QARVON_DUPLICATE_WHATSAPP: "DUPLICATE_WHATSAPP",
  QARVON_NO_DEFAULT_PIPELINE: "NO_DEFAULT_PIPELINE",
  QARVON_LEAD_NOT_FOUND: "NOT_FOUND",
  QARVON_STAGE_NOT_FOUND: "NOT_FOUND",
  QARVON_PIPELINE_NOT_FOUND: "NOT_FOUND",
  QARVON_STAGE_PROTECTED: "STAGE_PROTECTED",
  QARVON_REASSIGN_STAGE_REQUIRED: "REASSIGN_STAGE_REQUIRED",
  QARVON_DEAL_VALUE_REQUIRED: "DEAL_VALUE_REQUIRED",
  QARVON_META_CREDENTIALS_REQUIRED: "VALIDATION_ERROR",
  QARVON_META_MARKETING_CREDENTIALS_REQUIRED: "VALIDATION_ERROR",
  QARVON_BUDGET_PERIOD_OVERLAP: "BUDGET_PERIOD_OVERLAP",
  QARVON_BUDGET_PERIOD_NOT_FOUND: "NOT_FOUND",
  QARVON_BUDGET_PERIOD_MIXED_CURRENCY: "BUDGET_PERIOD_MIXED_CURRENCY",
  QARVON_PRODUCTION_TASK_NOT_FOUND: "NOT_FOUND",
  QARVON_STAGE_INACTIVE: "STAGE_INACTIVE",
  QARVON_LEAD_NOT_LOST: "LEAD_NOT_LOST",
  QARVON_INVALID_CREDENTIAL: "INVALID_CREDENTIAL",
  QARVON_CLIENT_MATCH_AMBIGUOUS: "CLIENT_MATCH_AMBIGUOUS",
  QARVON_APPOINTMENT_CONFLICT: "APPOINTMENT_CONFLICT",
  QARVON_APPOINTMENT_NOT_FOUND: "NOT_FOUND",
  QARVON_BOOKING_LINK_INVALID: "BOOKING_LINK_INVALID",
  QARVON_BOOKING_SLOT_UNAVAILABLE: "BOOKING_SLOT_UNAVAILABLE",
  QARVON_BOOKING_TYPE_NOT_FOUND: "NOT_FOUND",
  QARVON_GOOGLE_NOT_CONNECTED: "GOOGLE_NOT_CONNECTED",
  QARVON_TEAM_MEMBER_NOT_FOUND: "NOT_FOUND",
  QARVON_LAST_ADMIN_PROTECTED: "LAST_ADMIN_PROTECTED",
  QARVON_RECEIVABLE_NOT_FOUND: "NOT_FOUND",
  QARVON_PAYABLE_NOT_FOUND: "NOT_FOUND",
  QARVON_RECEIVABLE_CANCELLED: "RECEIVABLE_CANCELLED",
  QARVON_PAYABLE_CANCELLED: "PAYABLE_CANCELLED",
  QARVON_PAYMENT_EXCEEDS_AMOUNT: "PAYMENT_EXCEEDS_AMOUNT",
  QARVON_PAYMENT_NOT_FOUND: "NOT_FOUND",
  QARVON_PAYMENT_ALREADY_REVERSED: "PAYMENT_ALREADY_REVERSED",
  QARVON_ACCOUNT_INACTIVE: "ACCOUNT_INACTIVE",
  QARVON_FORBIDDEN: "FORBIDDEN",
  QARVON_INTERNAL_CLIENT: "INTERNAL_CLIENT",
  QARVON_CLIENT_HAS_COMMERCIAL_HISTORY: "CLIENT_HAS_COMMERCIAL_HISTORY",
};

export function mapQarvonError(
  error: { message: string },
  fallbackMessage: string,
): AppError {
  const code = QARVON_ERROR_CODE_MAP[error.message];
  if (code) {
    return new AppError(code, fallbackMessage, error);
  }
  return new AppError("DATABASE_ERROR", fallbackMessage, error);
}

interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

// Loga o erro real do Postgres/PostgREST (code/message/details/hint) ANTES
// de qualquer AppError escondê-lo atrás de uma mensagem amigável para a UI
// — chamar sempre no ponto exato onde um `{ data, error }` do Supabase
// vira um throw, nunca só confiar no `cause` guardado no AppError (que
// pode nunca ser lido se quem chama só olha `error.message`/`error.code`).
// Só loga os 4 campos estruturais do erro (nunca o objeto inteiro sem
// filtrar) — PostgrestError nunca carrega token/secret, mas isso evita
// vazar acidentalmente algo que uma versão futura do client venha a
// incluir em outro campo do objeto.
export function logSupabaseError(operation: string, error: unknown): void {
  const err = (error ?? {}) as SupabaseErrorLike;
  console.error(`[supabase:${operation}]`, {
    code: err.code ?? null,
    message: err.message ?? String(error),
    details: err.details ?? null,
    hint: err.hint ?? null,
  });
}
