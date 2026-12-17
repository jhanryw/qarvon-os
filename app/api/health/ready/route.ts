import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Readiness: confirma configuração mínima e conexão com o banco. Resposta
// sem detalhes sensíveis (só ok/falha por componente). Liveness continua em /api/health.
export const dynamic = "force-dynamic";

export async function GET() {
  const checks = { config: false, database: false };
  checks.config = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (checks.config) {
    try {
      const { error } = await createAdminClient().from("organizations").select("id").limit(1);
      checks.database = !error;
    } catch {
      checks.database = false;
    }
  }
  const ready = checks.config && checks.database;
  return NextResponse.json({ status: ready ? "ready" : "degraded", checks }, { status: ready ? 200 : 503 });
}
