/**
 * Helpers comunes de consulta a Supabase (check, unico). Antes estaban en lib/data.ts.
 */
import "server-only";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Lanza un error legible si Supabase respondió con error.
 * Si la tabla todavía no existe, avisa en la terminal y devuelve vacío
 * para que el resto del sistema siga funcionando.
 */
export type Respuesta<T> = {
  data: T | null;
  error: { message: string; code?: string; hint?: string | null } | null;
  count?: number | null;
};

export function check<T>(res: Respuesta<T>, que: string): T {
  if (res.error && (res.error.code === "PGRST205" || res.error.code === "42P01")) {
    console.warn(`⚠ La tabla "${que}" no existe en Supabase todavía (ver supabase/crear_tablas_faltantes.sql)`);
    return [] as T;
  }
  if (res.error) {
    throw new Error(`Supabase (${que}): ${res.error.message}${res.error.hint ? ` — ${res.error.hint}` : ""}`);
  }
  return (res.data ?? []) as T;
}

export type RelacionSimple<T> = T | T[] | null;

export function unico<T>(relacion: RelacionSimple<T> | undefined): T | null {
  if (!relacion) return null;
  return Array.isArray(relacion) ? relacion[0] ?? null : relacion;
}
