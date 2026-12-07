import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import { clienteSesionBackend } from "@/db/supabase/backend";
import type { RolUsuario } from "@/modules/auth/auth.types";
import {
  esRolValido,
  tieneAlgunPermiso,
  tienePermiso,
  type Permiso,
} from "@/modules/auth/permisos";

export interface UsuarioAutorizado {
  id_usuario: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
}

export interface ContextoAutorizado {
  supabase: SupabaseClient;
  usuario: UsuarioAutorizado;
}

/**
 * Verifica que exista una sesión válida y un perfil activo con rol reconocido
 * en `public.usuario`. Devuelve:
 *   - 503 si Supabase no está configurado
 *   - 401 si no hay sesión
 *   - 403 si el usuario está inactivo, no tiene perfil o tiene rol inválido
 */
export async function requerirUsuarioActivo(): Promise<Resultado<ContextoAutorizado>> {
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return cliente;

  const { data: claimsData } = await cliente.data.auth.getClaims();
  const sub = (claimsData?.claims?.sub as string | undefined) ?? "";
  const email = (claimsData?.claims?.email as string | undefined) ?? "";

  if (!sub && !email) {
    return { ok: false, status: 401, error: "Debes iniciar sesión" };
  }

  let consulta = cliente.data
    .from("usuario")
    .select("id_usuario, nombre, email, rol")
    .eq("estado", "activo");

  consulta = sub ? consulta.eq("id_usuario", sub) : consulta.eq("email", email);

  const { data: perfil, error } = await consulta.maybeSingle();
  if (error) {
    console.error("[auth:requerirUsuarioActivo]", error.message);
    return {
      ok: false,
      status: 500,
      error: "No se pudo verificar los permisos del usuario",
    };
  }

  if (!perfil || !esRolValido(perfil.rol)) {
    return {
      ok: false,
      status: 403,
      error: "Tu cuenta no está activa o no tiene un rol asignado",
    };
  }

  return {
    ok: true,
    status: 200,
    data: {
      supabase: cliente.data,
      usuario: {
        id_usuario: String(perfil.id_usuario),
        nombre: String(perfil.nombre),
        email: String(perfil.email),
        rol: perfil.rol,
      },
    },
  };
}

/** Exige un permiso específico además de sesión y perfil activo. */
export async function requerirPermiso(
  permiso: Permiso,
): Promise<Resultado<ContextoAutorizado>> {
  const res = await requerirUsuarioActivo();
  if (!res.ok) return res;

  if (!tienePermiso(res.data.usuario.rol, permiso)) {
    return {
      ok: false,
      status: 403,
      error: "No tienes permiso para realizar esta operación",
    };
  }

  return res;
}

/** Exige al menos uno de los permisos indicados (útil para anulación propia/total). */
export async function requerirAlgunPermiso(
  permisos: readonly Permiso[],
): Promise<Resultado<ContextoAutorizado>> {
  const res = await requerirUsuarioActivo();
  if (!res.ok) return res;

  if (!tieneAlgunPermiso(res.data.usuario.rol, permisos)) {
    return {
      ok: false,
      status: 403,
      error: "No tienes permiso para realizar esta operación",
    };
  }

  return res;
}