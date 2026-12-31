import { after, NextResponse } from "next/server";
import { handleApi } from "@/lib/connect/api";
import { connectDb } from "@/lib/connect/db";
import { connectTick } from "@/lib/connect/worker";

export const runtime = "nodejs";

async function handler(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  let body: unknown = {};
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > 64_000) return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    try { body = text ? JSON.parse(text) : {}; } catch { return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 }); }
  }
  const res = await handleApi({ db: connectDb() }, { method: request.method, path, body, authorization: request.headers.get("authorization"), idempotencyKey: request.headers.get("idempotency-key") });
  if (request.method === "POST" && res.status < 300) after(() => connectTick().catch(() => undefined));
  return NextResponse.json(res.body, { status: res.status, headers: { "Cache-Control": "no-store" } });
}
export { handler as GET, handler as POST };
