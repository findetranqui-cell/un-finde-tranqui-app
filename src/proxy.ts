import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigurado } from "@/lib/supabase/config";

/**
 * Se ejecuta antes de cada página:
 * 1) refresca la sesión de Supabase Auth (cookies),
 * 2) manda a /login a quien no haya iniciado sesión,
 * 3) manda al dashboard a quien ya inició sesión y abre /login,
 * 4) UT-8: responde 401 en /api/* si no hay sesión (en vez de redirigir).
 *
 * El perfil activo (tabla usuario) se valida en el layout del sistema, para
 * no hacer una consulta a la BD en cada petición.
 */
export async function proxy(request: NextRequest) {
  if (!supabaseConfigurado) return NextResponse.next(); // modo datos de prueba

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // No poner código entre createServerClient y getClaims.
  const { data } = await supabase.auth.getClaims();
  const logueado = Boolean(data?.claims);
  const enLogin = request.nextUrl.pathname.startsWith("/login");
  const esApi = request.nextUrl.pathname.startsWith("/api/");
  const esSalir = request.nextUrl.pathname.startsWith("/auth/salir");

  if (!logueado && esApi) {
    return NextResponse.json({ error: "Debes iniciar sesión" }, { status: 401 });
  }
  if (!logueado && !enLogin && !esSalir) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (logueado && enLogin) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return response;
}

export const config = {
  // Todo menos archivos estáticos e imágenes
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
