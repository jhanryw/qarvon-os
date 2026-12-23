import { NextResponse, type NextRequest } from "next/server";
import { webhookPayloadSchema } from "@/lib/public-forms/validation/webhookPayload";
import { schedulePush } from "@/lib/notifications/schedule";
import { rateLimited } from "@/lib/scheduling/booking-http";
import { dispatchFormMetaEvent } from "@/lib/public-forms/meta-capi";
import { FormNotAvailableError, getFormEventSink } from "@/lib/public-forms/sink";

const MAX_BODY_BYTES = 20_000;

// Rota pública (sem sessão do OS). Validação server-side, limite de tamanho e
// rate limit preservados do Forms; o destino é o sink (persistência nativa).
export async function POST(request: NextRequest) {
  // Limite compartilhado entre réplicas (Postgres, rate_limit_hit) com queda para memória local.
  if (await rateLimited(request, "forms-progress", 30)) return NextResponse.json({ success: false, error: "rate_limited" }, { status: 429 });

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return NextResponse.json({ success: false, error: "payload_too_large" }, { status: 413 });

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: "invalid_json" }, { status: 400 });
  }
  const result = webhookPayloadSchema.safeParse(parsed);
  if (!result.success) return NextResponse.json({ success: false, error: "invalid_payload" }, { status: 400 });

  try {
    const { leadId, qualification } = await (await getFormEventSink()).accept(result.data);
    // CAPI por evento (desligada por padrão; nunca bloqueia a resposta nem lança).
    if (leadId) {
      try {
        await dispatchFormMetaEvent({ leadId, milestone: "IDENTIFIED" });
        if (qualification === "qualified") await dispatchFormMetaEvent({ leadId, milestone: "QUALIFIED" });
      } catch {
        // resposta e lead já estão gravados; falha de CAPI é reenviada pelo job form-capi-retry
      }
    }
    if (leadId) schedulePush();
    return NextResponse.json({ success: true, lead_id: leadId, session_id: result.data.session_id });
  } catch (error) {
    if (error instanceof FormNotAvailableError) {
      return NextResponse.json({ success: false, error: "form_not_available" }, { status: 404 });
    }
    // Nunca devolve sucesso sem persistir: o navegador mantém o evento na fila e reenvia.
    console.error(`persistência de formulário falhou event_id=${result.data.event_id}`);
    return NextResponse.json({ success: false, error: "persistence_error" }, { status: 503, headers: { "Retry-After": "5" } });
  }
}
