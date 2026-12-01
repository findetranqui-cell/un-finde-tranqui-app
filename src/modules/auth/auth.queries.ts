/**
 * Consultas de lectura — auth. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { RolUsuario } from "@/modules/auth/auth.types";
// ---------------------------------------------------------------------------
// Usuario actual
// ---------------------------------------------------------------------------

export interface UsuarioActual {
  id_usuario: string | null;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
}

/**
 * Usuario logueado en Supabase Auth, enlazado con la tabla `usuario` por email.
 * (Si la tabla `usuario` todavía no tiene a esa persona, se muestra el email.)
 */
export async function getUsuarioActual(): Promise<UsuarioActual> {
  if (!supabaseConfigurado) return mock.usuarios[0];
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined) ?? "";
  if (!email) return { id_usuario: null, nombre: "Invitado", email: "", rol: "—" };

  const res = await supabase
    .from("usuario")
    .select("id_usuario, nombre, email, rol")
    .eq("email", email)
    .maybeSingle();
  if (res.data) return res.data as UsuarioActual;
  return { id_usuario: null, nombre: email, email, rol: "sin rol" };
}
