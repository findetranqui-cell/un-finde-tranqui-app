import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import { supabaseConfigurado } from "./config";
import { createClient } from "./server";
import { createAdminClient } from "./admin";

/**
 * Devuelve el cliente de Supabase para el backend, solo si hay sesión.
 * - Con SUPABASE_SERVICE_ROLE_KEY → cliente admin (según el README del equipo).
 * - Sin ella → cliente con la sesión del usuario (respeta RLS).
 *
 * Vive aquí (y no en un módulo de dominio) para que productos, categorías
 * y cualquier otro recurso puedan usarlo sin acoplarse entre sí.
 */
export async function clienteBackend(): Promise<Resultado<SupabaseClient>> {
  const sesion = await clienteSesionBackend();
  if (!sesion.ok) return sesion;
  return { ok: true, status: 200, data: createAdminClient() ?? sesion.data };
}

/**
 * Cliente que conserva el JWT del usuario. Las RPC de inventario lo necesitan
 * porque auth.uid() identifica al responsable de la operación. Aunque exista
 * una SERVICE_ROLE_KEY para otros endpoints, no se debe sustituir este cliente
 * por uno anónimo de servicio al registrar compras.
 */
export async function clienteSesionBackend(): Promise<Resultado<SupabaseClient>> {
  if (!supabaseConfigurado) {
    return { ok: false, status: 503, error: "Supabase no está configurado (.env.local)" };
  }
  const cliente = await createClient();
  const { data } = await cliente.auth.getClaims();
  if (!data?.claims) return { ok: false, status: 401, error: "Debes iniciar sesión" };
  return { ok: true, status: 200, data: cliente };
}
