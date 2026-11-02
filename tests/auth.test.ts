/**
 * UT-8: acceder al sistema mediante autenticación.
 *
 * - src/proxy.ts: protege páginas y API según haya sesión o no.
 * - src/lib/auth-mensajes.ts: mensajes de error/aviso en español.
 *
 * Correr con: pnpm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  claims: null as Record<string, unknown> | null,
  configurado: true,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: mocks.claims ? { claims: mocks.claims } : null }) },
  }),
}));
vi.mock("@/lib/supabase/config", () => ({
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_KEY: "clave",
  get supabaseConfigurado() {
    return mocks.configurado;
  },
}));

const { proxy } = await import("@/proxy");
const { avisoMotivo, mensajeErrorLogin } = await import("@/lib/auth-mensajes");

const pedir = (ruta: string) => proxy(new NextRequest(`http://localhost${ruta}`));

beforeEach(() => {
  mocks.claims = null;
  mocks.configurado = true;
});

describe("proxy (UT-8)", () => {
  it("sin sesión redirige las páginas internas a /login", async () => {
    const res = await pedir("/categorias");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/login");
  });

  it("sin sesión responde 401 en la API", async () => {
    const res = await pedir("/api/productos");
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });

  it("sin sesión deja ver /login y /auth/salir", async () => {
    expect((await pedir("/login")).status).toBe(200);
    expect((await pedir("/auth/salir?motivo=no-habilitado")).status).toBe(200);
  });

  it("con sesión deja pasar a páginas y API", async () => {
    mocks.claims = { sub: "u1", email: "a@b.pe" };
    expect((await pedir("/dashboard")).status).toBe(200);
    expect((await pedir("/api/productos")).status).toBe(200);
  });

  it("con sesión, /login redirige al dashboard", async () => {
    mocks.claims = { sub: "u1" };
    const res = await pedir("/login");
    expect(res.headers.get("location")).toBe("http://localhost/dashboard");
  });

  it("en modo datos de prueba no exige sesión", async () => {
    mocks.configurado = false;
    expect((await pedir("/api/productos")).status).toBe(200);
  });
});

describe("mensajes de autenticación (UT-8)", () => {
  it("credenciales inválidas", () => {
    expect(mensajeErrorLogin({ message: "Invalid login credentials" })).toBe("Correo o contraseña incorrectos.");
    expect(mensajeErrorLogin({ code: "invalid_credentials" })).toBe("Correo o contraseña incorrectos.");
  });

  it("correo sin confirmar y demasiados intentos", () => {
    expect(mensajeErrorLogin({ message: "Email not confirmed" })).toContain("confirmar tu correo");
    expect(mensajeErrorLogin({ status: 429, message: "x" })).toContain("Demasiados intentos");
  });

  it("nunca muestra el mensaje técnico original", () => {
    expect(mensajeErrorLogin({ message: "Database error querying schema" })).toBe(
      "No se pudo iniciar sesión. Intenta nuevamente.",
    );
  });

  it("solo acepta motivos conocidos en /login?motivo=", () => {
    expect(avisoMotivo("no-habilitado")?.tono).toBe("warning");
    expect(avisoMotivo("sesion-cerrada")?.tono).toBe("info");
    expect(avisoMotivo("<script>")).toBeNull();
    expect(avisoMotivo(undefined)).toBeNull();
  });
});
