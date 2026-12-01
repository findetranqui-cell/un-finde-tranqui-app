import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

/**
 * Cliente con la SERVICE ROLE KEY: se salta las políticas RLS.
 * Solo se usa en el backend (API Routes), nunca en componentes del frontend.
 * Antes de usarlo, el endpoint debe verificar que el usuario inició sesión.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
