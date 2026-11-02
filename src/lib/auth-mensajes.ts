/**
 * UT-8: mensajes de autenticación que ve el usuario.
 *
 * Supabase Auth devuelve mensajes técnicos en inglés; aquí se traducen a
 * mensajes cortos en español. Nunca se muestra el mensaje crudo.
 */

/** Motivos con los que se redirige a /login?motivo=... */
export const MOTIVOS_LOGIN = {
  "no-habilitado": "Tu usuario no está habilitado para ingresar al sistema. Contacta al administrador.",
  "sesion-cerrada": "Cerraste sesión correctamente.",
} as const;

export type MotivoLogin = keyof typeof MOTIVOS_LOGIN;

export function avisoMotivo(
  motivo: string | string[] | undefined,
): { texto: string; tono: "warning" | "info" } | null {
  if (typeof motivo !== "string" || !(motivo in MOTIVOS_LOGIN)) return null;
  const clave = motivo as MotivoLogin;
  return { texto: MOTIVOS_LOGIN[clave], tono: clave === "sesion-cerrada" ? "info" : "warning" };
}

/** Traduce un error de signInWithPassword a un mensaje para el usuario. */
export function mensajeErrorLogin(error: { message?: string; status?: number; code?: string }): string {
  const mensaje = (error.message ?? "").toLowerCase();
  if (error.code === "invalid_credentials" || mensaje.includes("invalid login credentials")) {
    return "Correo o contraseña incorrectos.";
  }
  if (error.code === "email_not_confirmed" || mensaje.includes("email not confirmed")) {
    return "Debes confirmar tu correo antes de ingresar.";
  }
  if (error.status === 429 || error.code === "over_request_rate_limit" || mensaje.includes("rate limit")) {
    return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
  }
  if (mensaje.includes("fetch") || mensaje.includes("network")) {
    return "No se pudo conectar con el servidor. Revisa tu conexión.";
  }
  return "No se pudo iniciar sesión. Intenta nuevamente.";
}
