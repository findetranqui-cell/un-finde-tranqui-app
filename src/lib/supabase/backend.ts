import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/lib/resultado";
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
  if (!supabaseConfigurado) {
    return { ok: false, status: 503, error: "Supabase no está configurado (.env.local)" };
  }
  const sesion = await createClient();
  const { data } = await sesion.auth.getClaims();
  if (!data?.claims) return { ok: false, status: 401, error: "Debes iniciar sesión" };
  return { ok: true, status: 200, data: createAdminClient() ?? sesion };
}
