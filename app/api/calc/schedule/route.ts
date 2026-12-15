import { z } from "zod";
import { fail, mapRpcError, ok, readBody, rpc } from "@/lib/growth/public/http";
import { hashToken, TOKEN_RE } from "@/lib/growth/public/token";
import { issuePublicBookingLinkSystem } from "@/lib/scheduling/public-booking";

const schema = z.object({ sessionToken: z.string().regex(TOKEN_RE) }).strict();

// Reutiliza o agendamento nativo do OS (token com hash, expiração e uso restrito). O lead é o da PRÓPRIA sessão.
// Aqui só se registra o CLIQUE; reunião confirmada = agendamento criado na agenda (medido nas analytics).
export async function POST(request: Request) {
  const body = await readBody(request, "schedule", schema, 10);
  if ("res" in body) return body.res;
  const hash = hashToken(body.data.sessionToken);
  const baseUrl = process.env.APP_BASE_URL?.trim().replace(/\/$/, "");
  if (!baseUrl) return fail(503, "scheduling_not_configured");
  const { data, error } = await rpc()("calc_get_booking_target", { p_hash: hash });
  if (error) return mapRpcError(error);
  const t = data as { lead_id: string | null; enabled: boolean };
  if (!t.enabled || !t.lead_id) return fail(404, "not_available");
  try {
    const url = await issuePublicBookingLinkSystem(t.lead_id, baseUrl);
    await rpc()("calc_record_event", { p_hash: hash, p_type: "SCHEDULE_CLICKED", p_meta: {} });
    return ok({ url });
  } catch {
    return fail(503, "unavailable", { "Retry-After": "5" });
  }
}
