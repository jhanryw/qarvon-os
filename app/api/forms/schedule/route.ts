import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/public-forms/rateLimit";
import { issueSessionLink } from "@/lib/scheduling/booking-service";

const bodySchema = z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/), session_id: z.string().uuid() }).strict();

// Encaminha o visitante ao agendamento NATIVO depois que as respostas foram persistidas. Emite um token opaco
// ligado à PRÓPRIA sessão (qualificada, em formulário publicado com scheduling.mode = native e um tipo de
// agendamento ativo). A URL é relativa: o navegador já está no domínio público dos formulários.
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkRateLimit(`schedule:${ip}`)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  try {
    const result = await issueSessionLink(parsed.data.slug, parsed.data.session_id);
    if ("error" in result) return NextResponse.json({ error: "not_available", reason: result.error }, { status: 404 });
    return NextResponse.json({ url: result.url });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Retry-After": "5" } });
  }
}
