import { NextResponse } from "next/server";
import { connectEnv } from "@/lib/connect/env";
import { safeEqual } from "@/lib/connect/crypto";
import { connectTick } from "@/lib/connect/worker";
import { extractBearerToken } from "@/lib/integrations/leads/auth";

// Opcional: o worker do processo já roda o ciclo. Útil como cron de segurança (ex.: a cada 5 min).
export async function POST(request: Request) {
  const secret = connectEnv().jobsSecret;
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!secret || !token || !safeEqual(token, secret)) return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  const result = await connectTick();
  return NextResponse.json({ success: true, ...result });
}
