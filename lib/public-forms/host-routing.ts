// Isolamento entre domínio público (formulários) e administrativo (OS).
// Função pura: o proxy só aplica o resultado.
export type HostRoute =
  | { action: "pass" } // segue o fluxo normal (autenticação do OS)
  | { action: "public" } // rota pública de formulário/API de formulário, sem sessão
  | { action: "rewrite"; to: string } // domínio público: /<slug> -> /f/<slug>
  | { action: "notfound" };

const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;
// PWA: só no domínio administrativo, sem sessão (o navegador busca sem cookies)
const PWA_FILE = /^\/(sw\.js|manifest\.webmanifest|offline\.html)$/;
const STATIC_FILE = /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/;

export function publicFormsHost(env: string | undefined = process.env.PUBLIC_FORMS_HOST): string {
  return (env?.trim() || "form.qarvon.com").toLowerCase();
}

export function publicCalculatorHost(env: string | undefined = process.env.PUBLIC_CALCULATOR_HOST): string {
  return (env?.trim() || "calculadora.qarvon.com").toLowerCase();
}

export function normalizeHost(host: string | null): string {
  return (host ?? "").split(":")[0].toLowerCase();
}

// Caminhos públicos do próprio OS que nunca exigem sessão (comportamento anterior do proxy).
const ADMIN_HOST_BYPASS = /^\/(api\/health|api\/integrations|api\/jobs|api\/booking|api\/connect\/(webhooks|v1)|agendar|privacidade|robots\.txt)(\/|$)/;

// Agendamento público nativo: páginas /agendar/... e API de horários/reserva/gerenciamento. Nada além disso.
export function isPublicBookingPath(pathname: string): boolean {
  return /^\/agendar\/(?:[a-z0-9][a-z0-9-]{1,39}|[0-9a-f]{64}|(?:gerenciar|cancelar|reagendar)\/[A-Za-z0-9_-]{16,128})\/?$/.test(pathname)
    || /^\/api\/booking\/(slots|book|manage)$/.test(pathname);
}

export function isPublicFormPath(pathname: string): boolean {
  return /^\/f\/[a-z0-9-]+\/?$/.test(pathname) || pathname === "/api/forms/progress" || pathname === "/api/forms/schedule";
}

// Lista explícita do que o host da calculadora serve. Todo o resto é 404.
export function isPublicCalculatorPath(pathname: string): boolean {
  return pathname === "/c" || /^\/api\/calc\/(session|simulate|event|contact|schedule)$/.test(pathname) || /^\/api\/calc\/report\/[A-Za-z0-9_-]{43}$/.test(pathname);
}
const CALC_ANY = /^\/(c|api\/calc)(\/|$)/;

export function routeForHost(hostHeader: string | null, pathname: string, publicHost = publicFormsHost(), knownSlug: (slug: string) => boolean = () => false, calcHost = publicCalculatorHost()): HostRoute {
  if (normalizeHost(hostHeader) === calcHost.split(":")[0]) {
    if (pathname === "/") return { action: "rewrite", to: "/c" };
    if (isPublicCalculatorPath(pathname) || STATIC_FILE.test(pathname)) return { action: "public" };
    return { action: "notfound" };
  }
  // as superfícies da calculadora não existem nos hosts administrativo e de formulários
  if (CALC_ANY.test(pathname)) return { action: "notfound" };
  const onPublicHost = normalizeHost(hostHeader) === publicHost.split(":")[0];
  if (onPublicHost) {
    // domínio público: só formulários, a API de progresso e arquivos estáticos
    if (isPublicFormPath(pathname) || isPublicBookingPath(pathname)) return { action: "public" };
    if (STATIC_FILE.test(pathname)) return { action: "public" };
    const slug = pathname.replace(/^\/|\/$/g, "");
    if (SLUG.test(slug) && knownSlug(slug)) return { action: "rewrite", to: `/f/${slug}` };
    return { action: "notfound" };
  }
  if (isPublicFormPath(pathname) || ADMIN_HOST_BYPASS.test(pathname) || STATIC_FILE.test(pathname) || PWA_FILE.test(pathname)) return { action: "public" };
  return { action: "pass" };
}

// Slug candidato a rewrite no domínio público (o proxy consulta o banco só para ele).
export function candidateSlug(pathname: string): string | null {
  const slug = pathname.replace(/^\/|\/$/g, "");
  return SLUG.test(slug) ? slug : null;
}
