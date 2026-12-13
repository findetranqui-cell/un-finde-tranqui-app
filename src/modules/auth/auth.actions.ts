"use server";

/**
 * Login en dos pasos (UT-8):
 *   1) `iniciarSesion`: valida correo + contraseña y envía un código de 6 dígitos al correo.
 *   2) `verificarCodigo`: con el código correcto recién se crea la sesión.
 *
 * Las contraseñas las guarda Supabase Auth cifradas con bcrypt (auth.users.encrypted_password);
 * nunca pasan por public.usuario ni se guardan en texto plano.
 *
 * El correo con el código lo envía Supabase Auth por el SMTP configurado en el proyecto
 * (remitente @unfindetranqui.com). Ver supabase/README.md → "Login con código".
 *
 * Sin Supabase configurado (modo datos de prueba) el código es siempre 123456.
 */
import { createClient as createSupabaseJs } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import {
  codigoSchema,
  loginSchema,
  recuperarEmailSchema,
  restablecerPasswordSchema,
} from "@/modules/auth/auth.schema";
import { esRolValido, rutaInicialParaRol } from "@/modules/auth/permisos";
import { borrarPreLogin, guardarPreLogin, leerPreLogin } from "@/modules/auth/pre-login";

export type PasoLogin =
  | { ok: true; paso: "codigo"; email: string }
  | { ok: true; paso: "listo"; destino: string }
  | { ok: false; error: string };

const CODIGO_PRUEBA = "123456";
const CREDENCIALES_INCORRECTAS = "Correo o contraseña incorrectos.";

type ErrorSupabase = { message?: string; code?: string; status?: number } | null;

/** Traduce los errores de Supabase Auth al enviar o verificar el código. */
function mensajeErrorCodigo(error: NonNullable<ErrorSupabase>): string {
  const msg = (error.message ?? "").toLowerCase();
  const code = error.code ?? "";
  if (code === "otp_expired" || msg.includes("expired") || msg.includes("invalid")) {
    return "El código es incorrecto o ya venció. Revisa tu correo o pide uno nuevo.";
  }
  if (code === "over_email_send_rate_limit" || msg.includes("rate limit")) {
    return "Se enviaron demasiados correos. Espera unos minutos e inténtalo de nuevo.";
  }
  const espera = /after (\d+) seconds?/.exec(msg);
  if (espera) return `Por seguridad, espera ${espera[1]} segundos antes de pedir otro código.`;
  if (msg.includes("smtp") || msg.includes("sending")) {
    console.error("[auth:envio-correo]", JSON.stringify({ message: error.message, code, status: error.status }));
    return "No se pudo enviar el correo con el código. Contacta al administrador.";
  }
  console.error("[auth:codigo]", JSON.stringify({ message: error.message, code, status: error.status }));
  return "No se pudo completar la verificación. Intenta nuevamente.";
}

/** Envía el código al correo. Solo a usuarios que ya existen (no crea cuentas). */
async function enviarCodigo(email: string): Promise<ErrorSupabase> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  return error;
}

// ---------------------------------------------------------------------------
// Paso 1: correo + contraseña → se envía el código
// ---------------------------------------------------------------------------
export async function iniciarSesion(entrada: unknown): Promise<PasoLogin> {
  const parsed = loginSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { email, password } = parsed.data;

  if (!supabaseConfigurado) {
    await new Promise((r) => setTimeout(r, 400));
    if (!email.endsWith("@unfindetranqui.pe")) return { ok: false, error: CREDENCIALES_INCORRECTAS };
    return { ok: true, paso: "codigo", email };
  }

  // Cliente temporal sin cookies: comprobar la contraseña NO deja una sesión abierta.
  const temporal = createSupabaseJs(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error } = await temporal.auth.signInWithPassword({ email, password });
  if (error || !authData.user) {
    if (error && error.message !== "Invalid login credentials") {
      console.error("[auth:iniciarSesion]", JSON.stringify({ message: error.message, code: error.code }));
    }
    return { ok: false, error: CREDENCIALES_INCORRECTAS };
  }

  const { data: perfil, error: errPerfil } = await temporal
    .from("usuario")
    .select("rol")
    .eq("id_usuario", authData.user.id)
    .eq("estado", "activo")
    .maybeSingle();

  // Se cierra solo esta sesión temporal (no las de otros dispositivos).
  await temporal.auth.signOut({ scope: "local" });

  if (errPerfil) return { ok: false, error: "No se pudo verificar tu perfil de acceso. Intenta nuevamente." };
  if (!perfil || !esRolValido(perfil.rol)) {
    return { ok: false, error: "Tu cuenta está inactiva o no tiene un rol asignado." };
  }

  if (!(await guardarPreLogin(email))) {
    console.error("[auth:iniciarSesion] Falta LOGIN_COOKIE_SECRET o SUPABASE_SERVICE_ROLE_KEY");
    return { ok: false, error: "El inicio de sesión no está configurado en el servidor. Contacta al administrador." };
  }

  const errEnvio = await enviarCodigo(email);
  if (errEnvio) {
    await borrarPreLogin();
    return { ok: false, error: mensajeErrorCodigo(errEnvio) };
  }

  return { ok: true, paso: "codigo", email };
}

// ---------------------------------------------------------------------------
// Paso 2: código del correo → se crea la sesión
// ---------------------------------------------------------------------------
export async function verificarCodigo(entrada: unknown): Promise<PasoLogin> {
  const parsed = codigoSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Código inválido" };
  const { codigo } = parsed.data;

  if (!supabaseConfigurado) {
    await new Promise((r) => setTimeout(r, 300));
    if (codigo !== CODIGO_PRUEBA) return { ok: false, error: "El código es incorrecto (modo prueba: 123456)." };
    return { ok: true, paso: "listo", destino: "/" };
  }

  const email = await leerPreLogin();
  if (!email) {
    return { ok: false, error: "Tu verificación venció. Vuelve a ingresar tu correo y contraseña." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: codigo, type: "email" });
  if (error || !data.user) {
    return { ok: false, error: error ? mensajeErrorCodigo(error) : "No se pudo verificar el código." };
  }

  await borrarPreLogin();

  const { data: perfil } = await supabase
    .from("usuario")
    .select("rol")
    .eq("id_usuario", data.user.id)
    .eq("estado", "activo")
    .maybeSingle();

  if (!perfil || !esRolValido(perfil.rol)) {
    await supabase.auth.signOut({ scope: "local" });
    return { ok: false, error: "Tu cuenta está inactiva o no tiene un rol asignado." };
  }

  return { ok: true, paso: "listo", destino: rutaInicialParaRol(perfil.rol) };
}

// ---------------------------------------------------------------------------
// Reenviar el código (solo si el paso 1 sigue vigente)
// ---------------------------------------------------------------------------
export async function reenviarCodigo(): Promise<PasoLogin> {
  if (!supabaseConfigurado) return { ok: false, error: "Modo prueba: usa el código 123456." };

  const email = await leerPreLogin();
  if (!email) {
    return { ok: false, error: "Tu verificación venció. Vuelve a ingresar tu correo y contraseña." };
  }

  const error = await enviarCodigo(email);
  if (error) return { ok: false, error: mensajeErrorCodigo(error) };

  await guardarPreLogin(email); // renueva los 10 minutos
  return { ok: true, paso: "codigo", email };
}

/** "Usar otra cuenta": descarta el paso 1. */
export async function cancelarVerificacion(): Promise<void> {
  await borrarPreLogin();
}

// ---------------------------------------------------------------------------
// Recuperar contraseña (paso 1): enviar código al correo
// ---------------------------------------------------------------------------
export type ResultadoRecuperacion = { ok: true; email: string } | { ok: false; error: string };

/**
 * Siempre responde igual exista o no el correo, para no revelar qué cuentas existen.
 * Usa el mismo código del login (plantilla "Magic Link" con {{ .Token }}): la plantilla
 * "Reset password" del proyecto hosted no aplicaba los cambios y seguía mandando un enlace.
 */
export async function solicitarRecuperacion(entrada: unknown): Promise<ResultadoRecuperacion> {
  const parsed = recuperarEmailSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Correo inválido" };
  const { email } = parsed.data;

  if (!supabaseConfigurado) {
    await new Promise((r) => setTimeout(r, 300));
    return { ok: true, email };
  }

  // Cliente temporal sin cookies: pedir el código no toca la sesión del navegador.
  const temporal = createSupabaseJs(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // shouldCreateUser: false → a correos no registrados no se les envía nada (y no se crea cuenta).
  const { error } = await temporal.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    const msg = (error.message ?? "").toLowerCase();
    // Límite de envíos o falla del SMTP: se informa. Cualquier otro caso se trata como enviado.
    if (error.code === "over_email_send_rate_limit" || msg.includes("rate limit") || /after \d+ seconds?/.test(msg) || msg.includes("smtp") || msg.includes("sending")) {
      return { ok: false, error: mensajeErrorCodigo(error) };
    }
    console.error("[auth:solicitarRecuperacion]", JSON.stringify({ message: error.message, code: error.code }));
  }
  return { ok: true, email };
}

// ---------------------------------------------------------------------------
// Recuperar contraseña (paso 2): código + contraseña nueva
// ---------------------------------------------------------------------------
export async function restablecerPassword(
  entrada: unknown,
): Promise<{ ok: true } | { ok: false; error: string; campo?: "codigo" | "password" }> {
  const parsed = restablecerPasswordSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { email, codigo, password } = parsed.data;

  if (!supabaseConfigurado) {
    await new Promise((r) => setTimeout(r, 300));
    if (codigo !== CODIGO_PRUEBA) return { ok: false, error: "El código es incorrecto (modo prueba: 123456).", campo: "codigo" };
    return { ok: true };
  }

  // Cliente temporal sin cookies: verificar el código NO deja una sesión abierta en el navegador.
  const temporal = createSupabaseJs(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await temporal.auth.verifyOtp({ email, token: codigo, type: "email" });
  if (error || !data.session) {
    return { ok: false, error: error ? mensajeErrorCodigo(error) : "No se pudo verificar el código.", campo: "codigo" };
  }

  const { error: errUpdate } = await temporal.auth.updateUser({ password });
  if (errUpdate) {
    await temporal.auth.signOut({ scope: "local" });
    const msg = (errUpdate.message ?? "").toLowerCase();
    if (errUpdate.code === "same_password" || msg.includes("different from the old")) {
      return { ok: false, error: "La contraseña nueva debe ser distinta a la anterior.", campo: "password" };
    }
    if (errUpdate.code === "weak_password" || msg.includes("password")) {
      return { ok: false, error: "La contraseña no cumple los requisitos de seguridad.", campo: "password" };
    }
    console.error("[auth:restablecerPassword]", JSON.stringify({ message: errUpdate.message, code: errUpdate.code }));
    return { ok: false, error: "No se pudo cambiar la contraseña. Intenta nuevamente." };
  }

  // Cierra TODAS las sesiones de la cuenta: quien tuviera la contraseña vieja queda fuera.
  await temporal.auth.signOut({ scope: "global" });
  await borrarPreLogin();
  return { ok: true };
}
