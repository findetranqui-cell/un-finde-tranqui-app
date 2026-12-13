import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigurado } from "@/db/supabase/config";
import {
  esRolValido,
  puedeAccederRuta,
  rutaInicialParaRol,
} from "@/modules/auth/permisos";

/**
 * Se ejecuta antes de cada petición:
 * 1) refresca la sesión de Supabase Auth (cookies),
 * 2) manda a /login a quien no haya iniciado sesión,
 * 3) valida perfil activo y rol en rutas de página,
 * 4) redirige al inicio de su rol si intenta entrar a /login, / o a una ruta no permitida.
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
  const pathname = request.nextUrl.pathname;
  const logueado = Boolean(data?.claims);
  // /recuperar (¿Olvidaste tu contraseña?) es pública igual que /login.
  const enLogin = pathname.startsWith("/login") || pathname.startsWith("/recuperar");
  const esApi = pathname.startsWith("/api/");

  /** Conserva las cookies actualizadas/eliminadas de Supabase al redirigir. */
  function redirigir(destino: string) {
    const redirectResponse = NextResponse.redirect(new URL(destino, request.url));
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  // Las rutas /api/* validan sesión y rol por su cuenta (401/403 en JSON).
  if (esApi) return response;

  if (!logueado) {
    return enLogin ? response : redirigir("/login");
  }

  const sub = (data?.claims?.sub as string | undefined) ?? "";
  const email = (data?.claims?.email as string | undefined) ?? "";

  let consulta = supabase
    .from("usuario")
    .select("rol")
    .eq("estado", "activo");
  consulta = sub ? consulta.eq("id_usuario", sub) : consulta.eq("email", email);

  const { data: perfil, error } = await consulta.maybeSingle();

  if (error) {
    if (enLogin && request.nextUrl.searchParams.get("error") === "sin_acceso") {
      return response;
    }
    return redirigir("/login?error=sin_acceso");
  }

  // Usuario en Auth pero inactivo o sin perfil válido en public.usuario:
  // cerramos sesión para limpiar la cookie y evitar bucles de redirección.
  if (!perfil || !esRolValido(perfil.rol)) {
    await supabase.auth.signOut();
    if (enLogin && request.nextUrl.searchParams.get("error") === "cuenta_inactiva") {
      return response;
    }
    return redirigir("/login?error=cuenta_inactiva");
  }

  const rutaInicial = rutaInicialParaRol(perfil.rol);

  if (enLogin || pathname === "/") {
    return redirigir(rutaInicial);
  }

  if (!puedeAccederRuta(perfil.rol, pathname)) {
    return redirigir(rutaInicial);
  }

  return response;
}

export const config = {
  // Todo menos archivos estáticos e imágenes
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};