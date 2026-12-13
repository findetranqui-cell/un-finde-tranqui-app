import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Cookie firmada que prueba que el paso 1 del login (correo + contraseña) fue correcto.
 * Sin ella, el paso 2 (código del correo) no se acepta: así el código no reemplaza
 * a la contraseña, sino que se suma a ella.
 *
 * - httpOnly: el navegador no la puede leer ni modificar desde JavaScript.
 * - Firmada con HMAC-SHA256 (LOGIN_COOKIE_SECRET, o la service role key si no existe).
 * - Dura lo mismo que el código (10 minutos).
 */
const NOMBRE = "uft_prelogin";
export const VIGENCIA_SEGUNDOS = 10 * 60;

function secreto(): string | null {
  return process.env.LOGIN_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

function firmar(datos: string, clave: string): string {
  return createHmac("sha256", clave).update(datos).digest("base64url");
}

/** Guarda la cookie del paso 1. Devuelve false si falta el secreto en el servidor. */
export async function guardarPreLogin(email: string): Promise<boolean> {
  const clave = secreto();
  if (!clave) return false;
  const vence = Math.floor(Date.now() / 1000) + VIGENCIA_SEGUNDOS;
  const datos = Buffer.from(JSON.stringify({ e: email, x: vence })).toString("base64url");
  const store = await cookies();
  store.set(NOMBRE, `${datos}.${firmar(datos, clave)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: VIGENCIA_SEGUNDOS,
  });
  return true;
}

/** Devuelve el correo del paso 1 si la cookie existe, no venció y la firma es válida. */
export async function leerPreLogin(): Promise<string | null> {
  const clave = secreto();
  if (!clave) return null;
  const valor = (await cookies()).get(NOMBRE)?.value ?? "";
  const [datos, firma] = valor.split(".");
  if (!datos || !firma) return null;

  const esperada = Buffer.from(firmar(datos, clave));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;

  try {
    const { e, x } = JSON.parse(Buffer.from(datos, "base64url").toString()) as { e: string; x: number };
    if (typeof e !== "string" || typeof x !== "number") return null;
    if (x < Math.floor(Date.now() / 1000)) return null;
    return e;
  } catch {
    return null;
  }
}

export async function borrarPreLogin(): Promise<void> {
  (await cookies()).delete(NOMBRE);
}
