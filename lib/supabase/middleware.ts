import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { isPublicPath } from "@/lib/supabase/public-paths";
import { getServerSupabaseUrl } from "@/lib/supabase/internal-url";
import { getAuthCookieName } from "@/lib/supabase/auth-cookie-name";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    getServerSupabaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Mesmo nome de cookie do cliente de navegador e de
      // lib/supabase/server.ts, independentemente de qual URL
      // getServerSupabaseUrl() devolver (ver auth-cookie-name.ts).
      cookieOptions: { name: getAuthCookieName() },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const publicPath = isPublicPath(request.nextUrl.pathname);

  if (!user && !publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // volta para o destino (ex.: toque numa notificação) depois de entrar
    const next = request.nextUrl.pathname + request.nextUrl.search;
    url.search = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
    return NextResponse.redirect(url);
  }

  if (user && publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}
