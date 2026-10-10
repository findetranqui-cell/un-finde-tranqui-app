import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/lib/resultado";
import { supabaseConfigurado } from "./config";
import { createClient } from "./server";
import { createAdminClient } from "./admin";

interface OpcionesBackend {
  /**
   * Usa el admin client (service role) para bypasear RLS.
   *
   * SOLO para operaciones que:
   *   * NO llaman a RPCs con `auth.jwt()` o `auth.uid()`.
   *   * No dependen de la identidad del usuario en la base.
   *
   * Ejemplo válido: un job batch que limpia registros temporales.
   *
   * Ejemplo inválido: `supabase.rpc("registrar_venta", ...)` — esa RPC
   * identifica al usuario con `auth.jwt() ->> 'email'` y el admin client
   * no envía el JWT, por lo que la RPC falla con "No hay sesión activa".
   *
   * Por defecto es `false`: siempre se usa el cliente con la sesión del
   * usuario. Es la opción segura y coherente con RLS.
   */
  admin?: boolean;
}

/**
 * Devuelve el cliente de Supabase para el backend, solo si hay sesión.
 *
 * - Por defecto: cliente con la sesión del usuario (respeta RLS, propaga el
 *   JWT a las RPCs).
 * - Con `{ admin: true }`: cliente service role, bypasea RLS pero pierde
 *   identidad de usuario. Úsalo solo cuando sepas lo que haces.
 */
export async function clienteBackend(opciones: OpcionesBackend = {}): Promise<Resultado<SupabaseClient>> {
  if (!supabaseConfigurado) {
    return { ok: false, status: 503, error: "Supabase no está configurado (.env.local)" };
  }
  const sesion = await createClient();
  const { data } = await sesion.auth.getClaims();
  if (!data?.claims) return { ok: false, status: 401, error: "Debes iniciar sesión" };

  if (opciones.admin) {
    const admin = createAdminClient();
    if (!admin) {
      return {
        ok: false,
        status: 500,
        error: "El cliente administrador no está disponible (falta SUPABASE_SERVICE_ROLE_KEY)",
      };
    }
    return { ok: true, status: 200, data: admin };
  }

  return { ok: true, status: 200, data: sesion };
}
