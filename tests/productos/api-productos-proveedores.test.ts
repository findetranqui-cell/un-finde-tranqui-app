/**
 * UT-27 · Asociar proveedores a productos.
 *
 * Cubre los 5 criterios de aceptación de la HU más los casos borde del
 * checklist de la Fase 6 del plan.
 *
 * Estrategia (igual que el resto de suites del repo):
 *   * Se mockean las dependencias externas: `clienteSesionBackend` y
 *     `supabaseConfigurado`. Nada más.
 *   * Se ejecuta la lógica real de `src/modules/productos/productos.service.ts`:
 *     `validarProducto`, `actualizarProducto`, `crearProducto`,
 *     `guardarProveedores` y `errorBD`.
 *   * Se ejecuta la lógica real de `productoSchema` (Zod), que es la que
 *     atrapa duplicados en el payload antes de llamar a la RPC.
 *   * Se ejecuta el handler real de los endpoints `PUT /api/productos/:id`
 *     y `POST /api/productos`.
 *
 * La RPC `actualizar_producto_con_proveedores` es SQL y no se puede
 * ejecutar en Vitest. Lo que sí verificamos aquí es:
 *   * el payload que el endpoint envía a la RPC,
 *   * el mapeo de errores `P0001` / `23505` / `PGRST202` a códigos HTTP,
 *   * que el endpoint NO llama a la RPC cuando Zod ya rechazó el body.
 *
 * La lógica real de la RPC (FOR UPDATE, diff, validación de compras
 * registradas, auditoría) queda cubierta por el checklist manual de la
 * Fase 6, que se corre con `supabase db reset` + SQL de verificación.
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
  // El endpoint POST no lo usa, pero el módulo productos.ts re-exporta
  // `clienteBackend` como compatibilidad.
  clienteBackend: mocks.clienteSesionBackend,
}));
vi.mock("@/db/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/productos/productos.queries", () => ({ getProducto: vi.fn(async () => null) }));

const { PUT } = await import("@/app/api/productos/[id]/route");
const { POST } = await import("@/app/api/productos/route");

// -----------------------------------------------------------------------------
// Doble en memoria del cliente Supabase
//
// Reconoce las cadenas que usan los endpoints y `guardarProveedores`:
//   .rpc(fn, args)                                → { data, error }
//   .from("producto").insert(...).select().single() → { data, error }
//   .from("producto_proveedor").insert(...)       → awaitable { error }
//   .from("producto_proveedor").delete().eq(...)  → awaitable { error }
//   .from("proveedor").select().in(...).eq(...)   → awaitable { data, error }
// -----------------------------------------------------------------------------
type OpcionesCliente = {
  /** Respuesta de la RPC `actualizar_producto_con_proveedores`. */
  rpcResponse?: { data?: unknown; error?: { code?: string; message: string } | null };
  /** IDs que devuelve el `SELECT proveedor WHERE id IN (...) AND estado='activo'`. */
  proveedoresActivos?: number[];
};

type LlamadaRpc = { nombre: string; args: Record<string, unknown> };
type LlamadaInsert = { tabla: string; filas: Record<string, unknown> | Record<string, unknown>[] };
type LlamadaDelete = { tabla: string; filtros: { col: string; val: unknown }[] };

function setupCliente(opciones: OpcionesCliente = {}) {
  const llamadas = {
    rpc: [] as LlamadaRpc[],
    insert: [] as LlamadaInsert[],
    delete: [] as LlamadaDelete[],
  };

  const cliente = {
    auth: authMockAdmin,
    rpc: vi.fn(async (nombre: string, args: Record<string, unknown>) => {
      llamadas.rpc.push({ nombre, args });
      if (opciones.rpcResponse?.error) {
        return { data: null, error: opciones.rpcResponse.error };
      }
      return {
        data: opciones.rpcResponse?.data ?? { id_producto: 99, anadidos: [], eliminados: [], comunes: [] },
        error: null,
      };
    }),
    from(tabla: string) {
      if (tabla === "usuario") return usuarioTablaMock();
      return {
          select() {
          const filtros: { col: string; val: unknown }[] = [];
          const builder = {
            in(col: string, val: unknown) {
              filtros.push({ col, val });
              return builder;
            },
            eq(col: string, val: unknown) {
              filtros.push({ col, val });
              return builder;
            },
            single: async () => ({ data: { id_producto: 99 }, error: null }),
            then(onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) {
              // Simula el resultado del SELECT de proveedores activos
              const data = (opciones.proveedoresActivos ?? []).map((id) => ({ id_proveedor: id }));
              return Promise.resolve({ data, error: null }).then(onF, onR);
            },
          };
          return builder;
        },
        insert(filas: Record<string, unknown> | Record<string, unknown>[]) {
          llamadas.insert.push({ tabla, filas });
          return {
            select: () => ({
              single: async () => ({ data: { id_producto: 99 }, error: null }),
            }),
            then: (onF: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(onF),
          };
        },
        delete() {
          const filtros: { col: string; val: unknown }[] = [];
          return {
            eq: async (col: string, val: unknown) => {
              filtros.push({ col, val });
              llamadas.delete.push({ tabla, filtros });
              return { error: null };
            },
          };
        },
      };
    },
  };

  return { cliente, llamadas };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

function peticionPut(body: unknown, id = "2") {
  return new NextRequest(`http://localhost/api/productos/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function peticionPost(body: unknown) {
  return new NextRequest("http://localhost/api/productos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Payload completo válido (Zod exige todos los campos aunque la RPC ignore `stock_actual`). */
const productoBase = {
  id_categoria: 1,
  nombre: "Pisco Queirolo Acholado",
  marca: "Queirolo",
  capacidad: "750 ml",
  anada: 2024,
  estado: "activo" as const,
  stock_actual: 10,
  stock_minimo: 5,
  precio_venta: 55,
  proveedores: [{ id_proveedor: 1, precio_compra: 30 }],
};

beforeEach(() => {
  mocks.clienteSesionBackend.mockReset();
  mocks.supabaseConfigurado.valor = true;
});

// =============================================================================
// CA1 · Asociación exitosa
// =============================================================================
describe("UT-27 · CA1 · Asociación exitosa", () => {
  it("PUT con un proveedor nuevo llama a la RPC y devuelve 200", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase), parametros("2"));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({
      data: { id_producto: 2 },
      mensaje: expect.stringMatching(/Producto actualizado/),
    });

    // La RPC recibió el producto SIN `stock_actual` ni `proveedores` (se
    // desestructuran en `actualizarProducto` antes de construir el payload).
    expect(llamadas.rpc).toHaveLength(1);
    expect(llamadas.rpc[0].nombre).toBe("actualizar_producto_con_proveedores");
    const args = llamadas.rpc[0].args;
    expect(args.p_id_producto).toBe(2);
    expect(args.p_producto).toMatchObject({
      nombre: "Pisco Queirolo Acholado",
      marca: "Queirolo",
      id_categoria: 1,
    });
    expect(args.p_producto).not.toHaveProperty("stock_actual");
    expect(args.p_producto).not.toHaveProperty("proveedores");
    expect(args.p_proveedores).toEqual([{ id_proveedor: 1, precio_compra: 30 }]);
  });

  it("no llama a la RPC si el body no es JSON (400)", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut("esto no es json"), parametros("2"));

    expect(res.status).toBe(400);
    expect(llamadas.rpc).toHaveLength(0);
  });

  it("devuelve 401 si no hay sesión", async () => {
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await PUT(peticionPut(productoBase), parametros("2"));

    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });
});

// =============================================================================
// CA2 · Varios proveedores
// =============================================================================
describe("UT-27 · CA2 · Varios proveedores", () => {
  it("PUT con dos proveedores envía ambos a la RPC", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [
        { id_proveedor: 1, precio_compra: 30 },
        { id_proveedor: 2, precio_compra: 28.5 },
      ],
    };

    const res = await PUT(peticionPut(payload), parametros("2"));

    expect(res.status).toBe(200);
    expect(llamadas.rpc[0].args.p_proveedores).toEqual([
      { id_proveedor: 1, precio_compra: 30 },
      { id_proveedor: 2, precio_compra: 28.5 },
    ]);
  });

  it("PUT con `proveedores: []` se envía a la RPC como array vacío (desasocia todo)", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = { ...productoBase, proveedores: [] };

    const res = await PUT(peticionPut(payload), parametros("2"));

    expect(res.status).toBe(200);
    expect(llamadas.rpc[0].args.p_proveedores).toEqual([]);
  });
});

// =============================================================================
// CA3 · Relación duplicada
// =============================================================================
describe("UT-27 · CA3 · Relación duplicada", () => {
  it("Zod bloquea el mismo proveedor dos veces en el payload (400 con detalles) sin llamar a la RPC", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [
        { id_proveedor: 1, precio_compra: 30 },
        { id_proveedor: 1, precio_compra: 35 },
      ],
    };

    const res = await PUT(peticionPut(payload), parametros("2"));
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toMatch(/proveedor ya está asociado/i);
    expect(json.detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ campo: "proveedores.1.id_proveedor" }),
      ]),
    );
    expect(llamadas.rpc).toHaveLength(0);
  });

  it("mapea 23505 de la RPC a 409 con mensaje específico (race de unicidad)", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        error: {
          code: "23505",
          message: 'duplicate key value violates unique constraint "producto_proveedor_id_producto_id_proveedor_key"',
        },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase), parametros("2"));

    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Ya existe una asociación con ese proveedor");
  });
});

// =============================================================================
// CA4 · Desasociación
// =============================================================================
describe("UT-27 · CA4 · Desasociación", () => {
  it("mapea P0001 de compras registradas a 400 conservando el mensaje", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        error: {
          code: "P0001",
          message:
            'No se puede desasociar al proveedor "Distribuidora Santa Rita SAC" del producto: tiene 3 compra(s) registrada(s)',
        },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(
      peticionPut({ ...productoBase, proveedores: [] }),
      parametros("2"),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      'No se puede desasociar al proveedor "Distribuidora Santa Rita SAC" del producto: tiene 3 compra(s) registrada(s)',
    );
  });

  it("permite desasociar cuando la RPC responde OK (sin compras registradas)", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        data: { id_producto: 2, anadidos: [], eliminados: [1], comunes: [] },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(
      peticionPut({ ...productoBase, proveedores: [] }),
      parametros("2"),
    );

    expect(res.status).toBe(200);
  });
});

// =============================================================================
// CA5 · Proveedor inactivo
// =============================================================================
describe("UT-27 · CA5 · Proveedor inactivo", () => {
  it("mapea P0001 de proveedor inactivo a 400 al AÑADIR uno nuevo", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        error: {
          code: "P0001",
          message: 'El proveedor "Licores del Sur EIRL" está inactivo y no se puede asociar',
        },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(
      peticionPut(
        {
          ...productoBase,
          proveedores: [{ id_proveedor: 5, precio_compra: 20 }],
        },
        "2",
      ),
      parametros("2"),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      'El proveedor "Licores del Sur EIRL" está inactivo y no se puede asociar',
    );
  });

  it("conservar un proveedor inactivo ya asociado NO dispara error (viaja como `comunes` en la RPC)", async () => {
    // La RPC devuelve OK: el inactivo ya estaba asociado y no se añade ni se
    // elimina, solo se conserva. El backend no intenta validarlo de nuevo.
    const { cliente, llamadas } = setupCliente({
      rpcResponse: {
        data: { id_producto: 2, anadidos: [], eliminados: [], comunes: [5] },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [{ id_proveedor: 5, precio_compra: 20 }],
    };

    const res = await PUT(peticionPut(payload, "2"), parametros("2"));

    expect(res.status).toBe(200);
    expect(llamadas.rpc[0].args.p_proveedores).toEqual([{ id_proveedor: 5, precio_compra: 20 }]);
  });

  it("POST (creación) rechaza asociar un proveedor inactivo con 400", async () => {
    // El SELECT de proveedores activos devuelve [1] pero el payload pide [1, 2]
    // → `guardarProveedores` detecta que el 2 no está activo y aborta.
    const { cliente } = setupCliente({ proveedoresActivos: [1] });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [
        { id_proveedor: 1, precio_compra: 30 },
        { id_proveedor: 2, precio_compra: 25 },
      ],
    };

    const res = await POST(peticionPost(payload));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/proveedor #2.*inactivo/i);
  });

  it("POST (creación) con proveedores activos funciona (A1: no pasó por RPC)", async () => {
    const { cliente, llamadas } = setupCliente({ proveedoresActivos: [1, 2] });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticionPost(productoBase));

    expect(res.status).toBe(201);
    expect(llamadas.rpc).toHaveLength(0); // POST no usa la RPC
    // Se hicieron un INSERT de producto y uno de producto_proveedor
    const tablasInsertadas = llamadas.insert.map((l) => l.tabla);
    expect(tablasInsertadas).toContain("producto");
    expect(tablasInsertadas).toContain("producto_proveedor");
  });
});

// =============================================================================
// Validaciones Zod · casos borde
// =============================================================================
describe("UT-27 · validaciones Zod", () => {
  it("rechaza `id_proveedor = 0` (fila vacía) sin llamar a la RPC", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [{ id_proveedor: 0, precio_compra: 30 }],
    };

    const res = await PUT(peticionPut(payload), parametros("2"));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Selecciona un proveedor/i);
    expect(llamadas.rpc).toHaveLength(0);
  });

  it("rechaza `precio_compra = 0` sin llamar a la RPC", async () => {
    const { cliente, llamadas } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [{ id_proveedor: 1, precio_compra: 0 }],
    };

    const res = await PUT(peticionPut(payload), parametros("2"));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/precio de compra.*mayor a 0/i);
    expect(llamadas.rpc).toHaveLength(0);
  });

  it("rechaza un precio con más de 2 decimales", async () => {
    const { cliente } = setupCliente();
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const payload = {
      ...productoBase,
      proveedores: [{ id_proveedor: 1, precio_compra: 30.999 }],
    };

    const res = await PUT(peticionPut(payload), parametros("2"));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Máximo 2 decimales/i);
  });
});

// =============================================================================
// Mapeo de errores de la RPC · casos borde
// =============================================================================
describe("UT-27 · mapeo de errores de la RPC", () => {
  it("P0001 'El producto no existe' → 404 (conserva el contrato previo)", async () => {
    const { cliente } = setupCliente({
      rpcResponse: { error: { code: "P0001", message: "El producto no existe" } },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase, "999"), parametros("999"));

    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("El producto no existe");
  });

  it("P0001 'No hay sesión activa' → 400", async () => {
    const { cliente } = setupCliente({
      rpcResponse: { error: { code: "P0001", message: "No hay sesión activa" } },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase), parametros("2"));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("No hay sesión activa");
  });

  it("P0001 'Solo un administrador activo…' → 400 (RLS lógica de la RPC)", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        error: { code: "P0001", message: "Solo un administrador activo puede modificar productos" },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase), parametros("2"));

    expect(res.status).toBe(400);
  });

  it("PGRST202 (migración no aplicada) → 500 con mensaje genérico", async () => {
    const { cliente } = setupCliente({
      rpcResponse: {
        error: { code: "PGRST202", message: "Could not find the function" },
      },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(peticionPut(productoBase), parametros("2"));
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.error).toBe("El servicio de productos no está disponible");
    expect(json.error).not.toMatch(/PGRST202|Could not find/i);
  });
});

// =============================================================================
// Modo datos de prueba
// =============================================================================
describe("UT-27 · modo datos de prueba", () => {
  it("PUT sin Supabase devuelve 200 sin llamar a la RPC", async () => {
    mocks.supabaseConfigurado.valor = false;

    const res = await PUT(peticionPut(productoBase), parametros("2"));

    expect(res.status).toBe(200);
    expect((await res.json()).mensaje).toMatch(/modo prueba/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });
});
