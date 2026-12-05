import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { buildGoogleAuthUrl } from "@/lib/google/oauth";

// Inicia o fluxo OAuth para o usuário autenticado conectar o próprio
// Google Calendar. O "state" é um nonce aleatório guardado num cookie
// httpOnly de curta duração — o callback confirma que o valor devolvido
// pelo Google é o mesmo (CSRF), sem precisar de sessão/tabela própria
// para isso (padrão OAuth state recomendado pelo próprio Google).
export async function GET() {
  await getTenantContext(); // garante sessão válida antes de sair para o Google

  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(buildGoogleAuthUrl(state));
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return response;
}
