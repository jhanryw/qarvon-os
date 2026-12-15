import { NextResponse } from "next/server";
import type { z } from "zod";
import { checkRateLimit } from "@/lib/public-forms/rateLimit";
import { createAdminClient } from "@/lib/supabase/admin";

export const MAX_BODY = 24_000; // bytes

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
export function rpc(): Rpc {
  const admin = createAdminClient() as unknown as { rpc: Rpc };
  return (fn, args) => admin.rpc(fn, args);
}

const fail = (status: number, error: string, extra?: HeadersInit) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store", ...extra } });

// Limite de taxa + tamanho do corpo + validação estrita. Retorna os dados ou uma resposta de erro pronta.
export async function readBody<T extends z.ZodType>(request: Request, scope: string, schema: T, perMinute = 30): Promise<{ data: z.infer<T> } | { res: NextResponse }> {
  if (!checkRateLimit(`calc:${scope}:${clientIp(request)}`, perMinute)) return { res: fail(429, "rate_limited", { "Retry-After": "60" }) };
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return { res: fail(413, "payload_too_large") };
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY) return { res: fail(413, "payload_too_large") };
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { res: fail(400, "invalid_payload") }; }
  const parsed = schema.safeParse(json);
  return parsed.success ? { data: parsed.data } : { res: fail(400, "invalid_payload") };
}

export const ok = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
export { fail };
export function mapRpcError(error: { message: string }) {
  if (error.message.includes("QARVON_NOT_FOUND")) return fail(404, "not_available");
  if (error.message.includes("QARVON_INVALID_INPUT")) return fail(400, "invalid_payload");
  return fail(503, "unavailable", { "Retry-After": "5" });
}
