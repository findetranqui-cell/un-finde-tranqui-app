/**
 * Credenciales de Supabase (se leen de .env.local).
 * Supabase > Project Settings > API Keys:
 *   - URL del proyecto        → NEXT_PUBLIC_SUPABASE_URL
 *   - Publishable key (o anon) → NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 *
 * Si no están definidas, la app sigue funcionando con datos de prueba.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

export const supabaseConfigurado = Boolean(SUPABASE_URL && SUPABASE_KEY);
