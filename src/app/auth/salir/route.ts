/**
 * UT-8: cierra la sesión desde el servidor y vuelve a /login con un motivo.
 *
 * Lo usa el layout del sistema cuando hay una sesión válida de Supabase Auth
 * pero el usuario no tiene perfil activo/habilitado. Un Server Component no
 * puede borrar cookies, así que redirige aquí (Route Handler sí puede).
 */
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { MOTIVOS_LOGIN } from "@/lib/auth-mensajes";

export async function GET(request: NextRequest) {
  if (supabaseConfigurado) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  const motivo = request.nextUrl.searchParams.get("motivo") ?? "";
  const destino = new URL("/login", request.url);
  if (motivo in MOTIVOS_LOGIN) destino.searchParams.set("motivo", motivo);
  return NextResponse.redirect(destino);
}
