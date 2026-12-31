import { after, NextResponse } from "next/server";
import { connectEnv } from "@/lib/connect/env";
import { safeEqual } from "@/lib/connect/crypto";
import { ingest, verifySignature, webhookDeps } from "@/lib/connect/webhooks";
import { connectTick } from "@/lib/connect/worker";

export const runtime = "nodejs";
const MAX_BYTES = 4 * 1024 * 1024; // a Meta envia até 3 MB

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const expected = connectEnv().verifyToken;
  if (expected && q.get("hub.mode") === "subscribe" && safeEqual(q.get("hub.verify_token") ?? "", expected)) {
    return new NextResponse(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return new NextResponse(null, { status: 413 });
  const raw = Buffer.from(await request.arrayBuffer()); // assinatura vale sobre os bytes originais
  if (raw.length > MAX_BYTES) return new NextResponse(null, { status: 413 });
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) return new NextResponse(null, { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw.toString("utf8")); } catch { return new NextResponse(null, { status: 400 }); }
  try {
    await ingest(webhookDeps(), body);
  } catch (error) {
    console.error("[connect:webhook] ingestão:", error instanceof Error ? error.message : "erro");
    return new NextResponse(null, { status: 500 }); // a Meta reentrega
  }
  after(() => connectTick().catch(() => undefined));
  return new NextResponse(null, { status: 200 });
}
