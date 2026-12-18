import { NextResponse } from "next/server";
import { BookingError } from "@/lib/scheduling/booking-service";

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

const STATUS = { NOT_FOUND: 404, SLOT_UNAVAILABLE: 409, AVAILABILITY_UNVERIFIABLE: 503, INVALID_INPUT: 400, LINK_INVALID: 410 } as const;

export function bookingErrorResponse(error: unknown): NextResponse {
  if (error instanceof BookingError) {
    return NextResponse.json({ error: error.code, message: error.message }, { status: STATUS[error.code], headers: error.code === "AVAILABILITY_UNVERIFIABLE" ? { "Retry-After": "30" } : undefined });
  }
  console.error("booking: erro inesperado", error instanceof Error ? error.message.slice(0, 200) : "erro");
  return NextResponse.json({ error: "UNAVAILABLE", message: "Não foi possível concluir. Tente novamente." }, { status: 503, headers: { "Retry-After": "10" } });
}

/**
 * Rate limit compartilhado (Postgres) com queda para o limite em memória se o banco
 * falhar — nunca bloqueia visitantes legítimos por falha de infraestrutura.
 */
export async function rateLimited(request: Request, route: string, max: number): Promise<boolean> {
  const key = `${route}:${clientIp(request)}`.slice(0, 120);
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const client = createAdminClient() as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };
    const { data, error } = await client.rpc("rate_limit_hit", { p_key: key, p_max: max, p_window_seconds: 60 });
    if (!error && typeof data === "boolean") return !data;
  } catch { /* cai no limite local */ }
  const { checkRateLimit } = await import("@/lib/public-forms/rateLimit");
  return !checkRateLimit(key, max);
}
