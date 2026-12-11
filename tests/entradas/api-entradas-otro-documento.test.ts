/**
 * Regresión UT-247 · POST /api/entradas con tipo_documento="otro".
 *
 * La compra sugerida reutiliza el endpoint existente para no duplicar la
 * lógica transaccional de `registrar_entrada`. Este test fija el contrato
 * del que depende esa integración:
 *
 *   - Acepta tipo_documento="otro" sin serie y sin número.
 *   - Acepta tipo_documento="otro" con serie pero sin número.
 *   - Sigue rechazando un número elegido por el cliente (regla del schema:
 *     el correlativo lo genera el servidor por fecha + tipo + serie).
 *   - Sigue exigiendo sesión (401 sin login).
 *   - Pasa el IGV y los items a la RPC tal cual, sin recalcular nada en TS.
 *
 * Solo se sustituyen las dependencias externas (sesión y RPC). La validación
 * Zod (`validarEntrada`) se ejecuta de verdad, porque es justamente la capa
 * que hay que proteger de futuros cambios.
 *
 * Correr con: pnpm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { authMockAdmin, usuarioTablaMock } from "../auth-mock";

// -----------------------------------------------------------------------------
// Mocks (hoisted)
// -----------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  clienteSesionBackend: vi.fn(),
  supabaseConfigurado: { valor: true },
}));

vi.mock("@/db/supabase/backend", () => ({
  clienteSesionBackend: mocks.clienteSesionBackend,
  clienteBackend: mocks.clienteSesionBackend,
}));
vi.mock("@/db/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { POST } = await import("@/app/api/entradas/route");

// -----------------------------------------------------------------------------
// Doble en memoria del cliente Supabase: solo necesitamos registrar
// `rpc("registrar_entrada", ...)` y devolver una respuesta tipo PostgREST.
// -----------------------------------------------------------------------------
type OpcionesRpc = {
  error?: { code?: string; message: string } | null;
  data?: { id_entrada: number; subtotal: number; igv: number; total: number; lineas: number } | null;
};

function setupCliente(opciones: OpcionesRpc = {}) {
  const llamadas: { fn: string; args: Record<string, unknown> }[] = [];

  const cliente = {
    auth: authMockAdmin,
    from: (tabla: string) => (tabla === "usuario" ? usuarioTablaMock() : {}),
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      if (opciones.error) return { data: null, error: opciones.error };
      return {
        data:
          opciones.data ??
          { id_entrada: 501, subtotal: 100, igv: 0, total: 100, lineas: 1 },
        error: null,
      };
    }),
  };

  return { cliente, llamadas };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function peticion(body: unknown) {
  return new NextRequest("http://localhost/api/entradas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Body mínimo que el generador de compras sugeridas enviará. */
const compraSugeridaOtro = {
  id_proveedor: 1,
  tipo_documento: "otro" as const,
  fecha_documento: "2026-10-23",
  igv: 0,
  observacion: "Compra sugerida por productos más vendidos",
  items: [{ id_producto: 7, cantidad: 12, precio_compra: 18.5 }],
};

beforeEach(() => {
  mocks.clienteSesionBackend.mockReset();
  mocks.supabaseConfigurado.valor = true;
});

// -----------------------------------------------------------------------------
// Pruebas
// -----------------------------------------------------------------------------
describe("POST /api/entradas — tipo_documento='otro' (UT-247)", () => {
  it("acepta una compra sin serie ni número y devuelve 201", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion(compraSugeridaOtro));

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      data: { id_entrada: 501 },
      mensaje: expect.stringMatching(/Compra registrada/),
    });

    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].fn).toBe("registrar_entrada");
    // El endpoint debe enviar null, no string vacío, para que la RPC no
    // intente consumir un correlativo en `secuencia_entrada`.
    expect(llamadas[0].args.p_serie).toBeNull();
    expect(llamadas[0].args.p_numero).toBeNull();
    expect(llamadas[0].args.p_tipo_documento).toBe("otro");
    expect(llamadas[0].args.p_igv).toBe(0);
    expect(llamadas[0].args.p_items).toEqual(compraSugeridaOtro.items);
  });

  it("acepta serie sin número (RPC genera el correlativo cuando hay serie)", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(
      peticion({ ...compraSugeridaOtro, tipo_documento: "boleta", serie: "B001" }),
    );

    expect(res.status).toBe(201);
    expect(llamadas[0].args.p_serie).toBe("B001");
    expect(llamadas[0].args.p_numero).toBeNull();
  });

  it("sigue rechazando un número elegido por el cliente (400) sin llamar a la RPC", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(
      peticion({ ...compraSugeridaOtro, numero: "00000001" }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/número|automáticamente/i);
    expect(llamadas).toHaveLength(0);
  });

  it("sigue exigiendo sesión (401) sin tocar la RPC", async () => {
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await POST(peticion(compraSugeridaOtro));

    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });

  it("propaga el error de la RPC con su status (p. ej. proveedor inactivo)", async () => {
    const { cliente } = setupCliente({
      error: { code: "P0001", message: "El proveedor no existe o está inactivo" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion(compraSugeridaOtro));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("El proveedor no existe o está inactivo");
  });
});
