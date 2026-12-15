import { z } from "zod";
import { fail, mapRpcError, ok, readBody, rpc } from "@/lib/growth/public/http";
import { hashToken, newToken } from "@/lib/growth/public/token";

const schema = z.object({ attribution: z.record(z.string().max(40), z.string().max(300)).default({}) }).strict();

// Inicia uma sessão anônima. Nenhum lead é criado aqui. A organização vem da configuração pública, nunca do corpo.
export async function POST(request: Request) {
  const body = await readBody(request, "session", schema, 20);
  if ("res" in body) return body.res;
  const token = newToken();
  const { error } = await rpc()("calc_start_session", { p_hash: hashToken(token), p_attribution: body.data.attribution });
  if (error) return mapRpcError(error);
  return ok({ sessionToken: token });
}
export const GET = () => fail(405, "method_not_allowed");
