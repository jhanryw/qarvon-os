import { z } from "zod";
import { mapRpcError, ok, readBody, rpc } from "@/lib/growth/public/http";
import { hashToken, TOKEN_RE } from "@/lib/growth/public/token";

const schema = z.object({ sessionToken: z.string().regex(TOKEN_RE), step: z.number().int().min(1).max(8) }).strict();

export async function POST(request: Request) {
  const body = await readBody(request, "event", schema, 60);
  if ("res" in body) return body.res;
  const { error } = await rpc()("calc_record_event", { p_hash: hashToken(body.data.sessionToken), p_type: "STEP_COMPLETED", p_meta: { step: body.data.step } });
  return error ? mapRpcError(error) : ok({ ok: true });
}
