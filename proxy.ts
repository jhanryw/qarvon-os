import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { candidateSlug, normalizeHost, publicCalculatorHost, publicFormsHost, routeForHost } from "@/lib/public-forms/host-routing";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.headers.get("host");
  // Slugs vêm do Supabase (publicados pela interface, sem deploy). A consulta só
  // acontece no domínio público e só para um caminho com formato de slug.
  let known = false;
  const slug = candidateSlug(pathname);
  if (slug && normalizeHost(host) === publicFormsHost().split(":")[0]) {
    const { isPublishedSlug } = await import("@/lib/public-forms/repository");
    known = await isPublishedSlug(slug);
  }
  const route = routeForHost(host, pathname, publicFormsHost(), () => known, publicCalculatorHost());

  if (route.action === "notfound") return new NextResponse("Not found", { status: 404 });
  if (route.action === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = route.to;
    return NextResponse.rewrite(url);
  }
  // Rotas públicas (formulários, API de formulários, /agendar, jobs, health,
  // integrações, imagens estáticas) não usam a sessão do OS: sem updateSession
  // não há redirect para /login nem cookie administrativo no domínio público.
  // Motivos históricos de cada exclusão: docs/DECISIONS.md (#67) e o
  // comentário anterior deste arquivo (api/jobs e api/integrations autenticam
  // por Bearer; /agendar por token na URL).
  if (route.action === "public") return NextResponse.next();
  return updateSession(request);
}

export const config = {
  // Roda em tudo, exceto assets do Next: o isolamento por host precisa ver
  // também as rotas que antes eram excluídas do matcher.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
