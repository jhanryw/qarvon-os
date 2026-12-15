import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/public-forms/rateLimit";
import { createAdminClient } from "@/lib/supabase/admin";
import { issuePublicBookingLinkSystem } from "@/lib/scheduling/public-booking";

const bodySchema = z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/), session_id: z.string().uuid() }).strict();

// Agendamento nativo a partir do formulário. O token é emitido só para o lead da
// PRÓPRIA sessão, qualificada, em formulário publicado com scheduling.mode = native.
// O link aponta para o host administrativo (APP_BASE_URL): o host público nunca serve /agendar.
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkRateLimit(`schedule:${ip}`)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload" }, { status: 400 });

  const baseUrl = process.env.APP_BASE_URL?.trim().replace(/\/$/, "");
  if (!baseUrl) return NextResponse.json({ error: "scheduling_not_configured" }, { status: 503 });

  const admin = createAdminClient() as unknown as { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };
  const { data, error } = await admin.rpc("get_session_booking_target", { p_slug: parsed.data.slug, p_session_key: parsed.data.session_id });
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Retry-After": "5" } });
  const target = data as { lead_id: string | null; qualified: boolean; mode: string } | null;
  if (!target || target.mode !== "native" || !target.qualified || !target.lead_id) return NextResponse.json({ error: "not_available" }, { status: 404 });

  try {
    return NextResponse.json({ url: await issuePublicBookingLinkSystem(target.lead_id, baseUrl) });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Retry-After": "5" } });
  }
}
