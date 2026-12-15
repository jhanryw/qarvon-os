import { z } from "zod";
import { loadPublicConfig } from "@/lib/growth/public/config";
import { fail, mapRpcError, ok, readBody, rpc } from "@/lib/growth/public/http";
import { hashToken, newToken, REPORT_TTL_MS, TOKEN_RE } from "@/lib/growth/public/token";

const schema = z.object({
  sessionToken: z.string().regex(TOKEN_RE),
  name: z.string().trim().min(2).max(120),
  whatsapp: z.string().trim().max(30).regex(/^[0-9()+\-\s]*$/).nullable(),
  email: z.string().trim().max(200).email().nullable(),
  company: z.string().trim().max(160).nullable(),
  consent: z.object({ notice_version: z.string().max(40), promotional: z.boolean() }).strict(),
}).strict().refine((v) => v.whatsapp || v.email, "contact");

// Captura OPCIONAL de contato. Contato ≠ qualificação. O CRM aplica deduplicação e o critério de encaminhamento configurado.
export async function POST(request: Request) {
  const body = await readBody(request, "contact", schema, 10);
  if ("res" in body) return body.res;
  const config = await loadPublicConfig();
  if (!config || !config.capture_enabled) return fail(404, "not_available");
  const reportToken = newToken();
  const d = body.data;
  const { data, error } = await rpc()("calc_capture_contact", {
    p_hash: hashToken(d.sessionToken), p_contact: { name: d.name, whatsapp: d.whatsapp, email: d.email, company: d.company }, p_consent: d.consent,
    p_report_hash: hashToken(reportToken), p_report_expires: new Date(Date.now() + REPORT_TTL_MS).toISOString(),
  });
  if (error) return mapRpcError(error);
  const r = data as { schedulable: boolean };
  return ok({ reportUrl: `/api/calc/report/${reportToken}`, expiresInDays: 7, schedulable: !!r.schedulable });
}
