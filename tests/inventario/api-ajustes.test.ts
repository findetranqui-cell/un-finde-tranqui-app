/**
 * UT-35 · Handler POST /api/ajustes
 *
 * Estrategia (misma que el resto de suites del repo):
 *   * Se mockean solo las dependencias externas: sesión y flag de Supabase.
 *   * Se ejecuta la lógica real de src/modules/inventario/ajustes.service.ts
 *     (`validarAjusteEspecial`, `crearAjusteEspecial`, `errorBD`).
 *   * Se ejecuta la lógica real de `ajusteEspecialSchema` (Zod).
 *   * Se ejecuta el handler real de la ruta.
 *
 * Lo que se verifica explícitamente:
 *   * 201 con la forma { data: { id_documento, lineas, impacto }, mensaje }.
 *   * Los argumentos exactos que viajan a la RPC (`p_items`, `p_observacion`,
 *     `p_ip`, `p_estacion`).
 *   * Que se usa `clienteSesionBackend` y NO `clienteBackend`. Esta es la
 *     regresión más importante: con `clienteBackend` (admin client sin JWT)
 *     `auth.uid()` llega null y la RPC rechazaría a un admin válido.
 *   * Que los errores de dominio (P0001) llegan como 400 conservando el
 *     mensaje, y los técnicos (PGRST202) como 500 genérico.
 *   * Que en modo prueba se devuelve 201 sin llamar a la RPC.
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
  revalidatePath: vi.fn(),
}));

vi.mock("@/db/supabase/backend", () => ({
  // Solo `clienteSesionBackend` debe ser usado por el endpoint. Si alguien
  // importa `clienteBackend` en el futuro, este mock no lo expone: el test
  // falla en tiempo de import y no se oculta el bug.
  clienteSesionBackend: mocks.clienteSesionBackend,
}));
vi.mock("@/db/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const { POST } = await import("@/app/api/ajustes/route");

// -----------------------------------------------------------------------------
// Doble en memoria de la RPC
// -----------------------------------------------------------------------------
type OpcionesRpc = {
  error?: { code?: string; message: string } | null;
  data?: unknown;
};

function setupCliente(opciones: OpcionesRpc = {}) {
  const rpcLlamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    auth: authMockAdmin,
    from: (tabla: string) => (tabla === "usuario" ? usuarioTablaMock() : {}),
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      rpcLlamadas.push({ fn, args });
      if (opciones.error) return { data: null, error: opciones.error };
      return {
        data: Object.prototype.hasOwnProperty.call(opciones, "data")
          ? opciones.data
          : { id_documento: 42, lineas: 2, impacto: 15.5 },
        error: null,
      };
    }),
  };
  return { cliente, rpcLlamadas };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function peticion(
  body: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest("http://localhost/api/ajustes", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const payloadValido = {
  items: [
    { id_producto: 1, stock_fisico: 12, motivo: "Sobrante de Inventario" },
    { id_producto: 2, stock_fisico: 3, motivo: "Consumo Interno / Muestras" },
  ],
  observacion: "Conteo trimestral",
};

beforeEach(() => {
  mocks.clienteSesionBackend.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.supabaseConfigurado.valor = true;
});

// =============================================================================
// Camino feliz
// =============================================================================
describe("POST /api/ajustes — éxito", () => {
  it("201 con la forma esperada y usa clienteSesionBackend", async () => {
    const { cliente, rpcLlamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json).toMatchObject({
      data: { id_documento: 42, lineas: 2, impacto: 15.5 },
      mensaje: expect.stringMatching(/Ajuste especial aplicado \(2 líneas\)/),
    });

    // Verificación explícita de la dependencia: NO se debe usar
    // `clienteBackend` (admin client sin JWT → auth.uid() = null en la RPC).
    expect(mocks.clienteSesionBackend).toHaveBeenCalledTimes(1);

    expect(rpcLlamadas).toHaveLength(1);
    expect(rpcLlamadas[0].fn).toBe("registrar_ajuste_especial");
    expect(rpcLlamadas[0].args).toEqual({
      p_items: payloadValido.items,
      p_observacion: "Conteo trimestral",
      p_ip: null,
      p_estacion: "POS-CAJA-01", // default del handler
    });
  });

  it("captura x-forwarded-for y x-estacion (CA 11)", async () => {
    const { cliente, rpcLlamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(
      peticion(payloadValido, {
        "x-forwarded-for": "190.0.0.1, 10.0.0.1",
        "x-estacion": "POS-CAJA-07",
      }),
    );

    expect(res.status).toBe(201);
    expect(rpcLlamadas[0].args.p_ip).toBe("190.0.0.1"); // primer segmento
    expect(rpcLlamadas[0].args.p_estacion).toBe("POS-CAJA-07");
  });

  it("envía p_observacion = null si no viene observación", async () => {
    const { cliente, rpcLlamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const { observacion: _omit, ...sinObs } = payloadValido;
    void _omit;
    const res = await POST(peticion(sinObs));

    expect(res.status).toBe(201);
    expect(rpcLlamadas[0].args.p_observacion).toBeNull();
  });

  it("revalida las cuatro rutas afectadas", async () => {
    const { cliente } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    await POST(peticion(payloadValido));

    const rutas = mocks.revalidatePath.mock.calls.map((c) => c[0]);
    expect(rutas).toEqual(
      expect.arrayContaining([
        "/ajustes",
        "/productos",
        "/movimientos",
        "/dashboard",
      ]),
    );
  });

  it("mensaje singular cuando solo hay una línea", async () => {
    const { cliente } = setupCliente({
      data: { id_documento: 7, lineas: 1, impacto: -5 },
    });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    const json = await res.json();
    expect(json.mensaje).toMatch(/\(1 línea\)/);
  });
});

// =============================================================================
// Validaciones de forma
// =============================================================================
describe("POST /api/ajustes — validaciones", () => {
  it("400 si el cuerpo no es JSON", async () => {
    const res = await POST(peticion("esto no es json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 si items está vacío (Zod, sin tocar la sesión)", async () => {
    const res = await POST(peticion({ items: [] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/al menos un producto/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 con el mensaje del CA 3 si stock_fisico es negativo", async () => {
    const res = await POST(
      peticion({
        items: [
          { id_producto: 1, stock_fisico: -1, motivo: "Sobrante de Inventario" },
        ],
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe(
      "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema",
    );
    expect(json.detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ campo: "items.0.stock_fisico" }),
      ]),
    );
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 con el mensaje del CA 4 si falta el motivo", async () => {
    const res = await POST(
      peticion({ items: [{ id_producto: 1, stock_fisico: 5, motivo: "" }] }),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe(
      "Debe seleccionar un motivo de ajuste válido para cada producto afectado",
    );
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 si el motivo está fuera del catálogo", async () => {
    const res = await POST(
      peticion({
        items: [{ id_producto: 1, stock_fisico: 5, motivo: "Otro" }],
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/motivo de ajuste válido/i);
  });
});

// =============================================================================
// Sesión
// =============================================================================
describe("POST /api/ajustes — sesión", () => {
  it("401 si no hay sesión y no llama a la RPC", async () => {
    const { rpcLlamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
    expect(rpcLlamadas).toHaveLength(0);
  });

  it("propaga el status del cliente si Supabase no está configurado y el flag está mal alineado", async () => {
    // Caso defensivo: aunque `supabaseConfigurado` sea true (ya validado),
    // `clienteSesionBackend` puede fallar con 503 si en runtime no hay URL/key.
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 503,
      error: "Supabase no está configurado (.env.local)",
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/no está configurado/i);
  });
});

// =============================================================================
// Errores de la RPC (dominio vs técnicos)
// =============================================================================
describe("POST /api/ajustes — errores de la RPC", () => {
  it("400 conservando el mensaje si la RPC lanza P0001", async () => {
    const { cliente } = setupCliente({
      error: { code: "P0001", message: "No hay diferencias para aplicar" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("No hay diferencias para aplicar");
  });

  it("400 conservando el mensaje del CA 3 si la RPC lo revalida", async () => {
    const { cliente } = setupCliente({
      error: {
        code: "P0001",
        message:
          "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema",
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/ajuste de salida mayor/i);
  });

  it("500 genérico si la RPC no existe (PGRST202 / migración sin aplicar)", async () => {
    const { cliente } = setupCliente({
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(500);
    const body = await res.json();
    // No filtrar detalles técnicos al cliente.
    expect(body.error).not.toMatch(/PGRST202|Could not find/i);
    expect(body.error).toMatch(/no está disponible/i);
  });

  it("500 si la RPC devuelve datos inválidos (sin id_documento)", async () => {
    const { cliente } = setupCliente({ data: null });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/no devolvió un documento válido/i);
  });

  it("500 si la RPC devuelve un objeto sin id_documento numérico", async () => {
    const { cliente } = setupCliente({
      data: { id_documento: "abc", lineas: 1, impacto: 0 },
    });
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: true,
      status: 200,
      data: cliente,
    });

    const res = await POST(peticion(payloadValido));
    expect(res.status).toBe(500);
  });
});

// =============================================================================
// Modo datos de prueba
// =============================================================================
describe("POST /api/ajustes — modo datos de prueba", () => {
  it("201 sin llamar a la sesión ni a la RPC si Supabase no está configurado", async () => {
    mocks.supabaseConfigurado.valor = false;

    const res = await POST(peticion(payloadValido));
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data).toBeNull();
    expect(json.mensaje).toMatch(/modo prueba/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("en modo prueba también valida Zod (CA 3 / CA 4)", async () => {
    mocks.supabaseConfigurado.valor = false;

    const res = await POST(
      peticion({
        items: [
          { id_producto: 1, stock_fisico: -5, motivo: "Sobrante de Inventario" },
        ],
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/ajuste de salida mayor/i);
  });
});
