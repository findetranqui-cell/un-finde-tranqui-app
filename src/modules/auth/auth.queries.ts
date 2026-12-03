/**
 * Consultas de lectura — auth.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { redirect } from "next/navigation";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { RolUsuario } from "@/modules/auth/auth.types";
import {
  esRolValido,
  rutaInicialParaRol,
  tienePermiso,
  type Permiso,
} from "@/modules/auth/permisos";

export interface UsuarioActual {
  id_usuario: string | null;
  nombre: string;
  email: string;
  rol: RolUsuario | string;
}

/**
 * Usuario logueado en Supabase Auth, enlazado con la tabla `usuario`.
 * Solo considera perfiles con estado `'activo'`.
 */
export async function getUsuarioActual(): Promise<UsuarioActual> {
  if (!supabaseConfigurado) return mock.usuarios[0];
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = (data?.claims?.sub as string | undefined) ?? "";
  const email = (data?.claims?.email as string | undefined) ?? "";
  if (!sub && !email) return { id_usuario: null, nombre: "Invitado", email: "", rol: "—" };

  let consulta = supabase
    .from("usuario")
    .select("id_usuario, nombre, email, rol")
    .eq("estado", "activo");

  consulta = sub ? consulta.eq("id_usuario", sub) : consulta.eq("email", email);

  const res = await consulta.maybeSingle();
  if (res.data) return res.data as UsuarioActual;
  return { id_usuario: null, nombre: email || "Usuario", email, rol: "sin rol" };
}

/**
 * Guard para Server Components (`page.tsx`).
 * Debe llamarse al inicio de la página, antes de consultar datos de negocio,
 * para no ejecutar queries no autorizadas en paralelo con `layout.tsx`.
 */
export async function requerirAccesoPagina(permiso: Permiso): Promise<UsuarioActual> {
  const usuario = await getUsuarioActual();
  if (!esRolValido(usuario.rol)) {
    redirect(usuario.rol === "—" ? "/login" : "/login?error=cuenta_inactiva");
  }
  if (!tienePermiso(usuario.rol, permiso)) {
    redirect(rutaInicialParaRol(usuario.rol));
  }
  return usuario;
}