/**
 * Fase 9 · Tests de los endpoints PUT y PATCH /api/categorias/:id.
 *
 * Solo se sustituyen las dependencias externas (sesión y cliente Supabase)
 * por dobles en memoria. La lógica real de `categorias.ts` — validarCategoriaUpdate,
 * validarEstado, actualizarCategoria, cambiarEstadoCategoria, nombreDisponible
 * y errorBD — se ejecuta tal cual.
 *
 * Casos cubiertos:
 *   PUT
 *     - Actualiza nombre y descripción → 200.
 *     - Ignora `estado` aunque venga en el body → 200 y el UPDATE no incluye `estado`.
 *     - Rechaza nombre vacío → 400 sin tocar BD.
 *     - Cuerpo no JSON → 400.
 *     - Sin sesión → 401.
 *
 *   PATCH
 *     - Dar de baja sin motivo → 400 sin llamar a la RPC.
 *     - Dar de baja con motivo válido → 200 y RPC con p_motivo correcto.
 *     - Reactivar sin motivo → 200 y RPC con p_motivo = null.
 *     - P0001 de la RPC → 400 conservando el mensaje.
 *     - Cuerpo no JSON → 400.
 *     - ID inválido → 400.
 *     - Sin sesión → 401.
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
  clienteBackend: vi.fn(),
  supabaseConfigurado: { valor: true },
}));

vi.mock("@/db/supabase/backend", () => ({
  clienteBackend: mocks.clienteBackend,
  clienteSesionBackend: mocks.clienteBackend,
}));
vi.mock("@/db/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/categorias/categorias.queries", () => ({ getCategorias: vi.fn(async () => []) }));

const { PUT, PATCH } = await import("@/app/api/categorias/[id]/route");

// -----------------------------------------------------------------------------
// Doble en memoria del cliente Supabase
//
// Para PUT, `actualizarCategoria` usa:
//   from("categoria").select(...).ilike(...).neq(...)  → { count, error } (awaitable)
//   from("categoria").update(payload).eq(...).select(...)  → { data, error } (awaitable)
//
// Para PATCH, `cambiarEstadoCategoria` usa:
//   rpc("cambiar_estado_categoria", args) → { data, error }
// -----------------------------------------------------------------------------
type OpcionesCliente = {
  /** Filas que devolverá la comprobación de unicidad. 0 = nombre libre. */
  countNombre?: number;
  /** Si se define, el UPDATE devuelve este error. */
  errorUpdate?: { code?: string; message: string } | null;
  /** Filas que devuelve el UPDATE en caso de éxito. */
  dataUpdate?: { id_categoria: number }[];
  /** Si se define, la RPC devuelve este error. */
  errorRpc?: { code?: string; message: string } | null;
  /** Payload que devuelve la RPC en caso de éxito. */
  dataRpc?: { id_categoria: number; estado: string } | null;
};

type LlamadaUpdate = { tabla: string; payload: Record<string, unknown> };
type LlamadaRpc = { fn: string; args: Record<string, unknown> };

function setupCliente(opciones: OpcionesCliente = {}) {
  const updateLlamadas: LlamadaUpdate[] = [];
  const rpcLlamadas: LlamadaRpc[] = [];

  const cliente = {
    auth: authMockAdmin,
    from(tabla: string) {
      if (tabla === "usuario") return usuarioTablaMock();
      return {
        select() {
          const filtros: { col: string; val: unknown }[] = [];
          const builder = {
            ilike(col: string, val: unknown) {
              filtros.push({ col, val });
              return builder;
            },
            neq(col: string, val: unknown) {
              filtros.push({ col, val });
              return builder;
            },
            then(onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) {
              return Promise.resolve({
                count: opciones.countNombre ?? 0,
                error: null,
              }).then(onF, onR);
            },
          };
          return builder;
        },
        update(payload: Record<string, unknown>) {
          updateLlamadas.push({ tabla, payload });
          const resultado = opciones.errorUpdate
            ? { data: null, error: opciones.errorUpdate }
            : {
                data: opciones.dataUpdate ?? [{ id_categoria: 1 }],
                error: null,
              };
          const thenable = {
            eq: () => thenable,
            select: () => thenable,
            then: (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
              Promise.resolve(resultado).then(onF, onR),
          };
          return thenable;
        },
      };
    },
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      rpcLlamadas.push({ fn, args });
      if (opciones.errorRpc) return { data: null, error: opciones.errorRpc };
      return {
        data: opciones.dataRpc ?? { id_categoria: 1, estado: "inactivo" },
        error: null,
      };
    }),
  };

  return { cliente, updateLlamadas, rpcLlamadas };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

function peticion(method: "PUT" | "PATCH", body: unknown, id = "2") {
  return new NextRequest(`http://localhost/api/categorias/${id}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.clienteBackend.mockReset();
  mocks.supabaseConfigurado.valor = true;
});

// =============================================================================
// PUT /api/categorias/:id
// =============================================================================
describe("PUT /api/categorias/:id — actualización sin estado", () => {
  it("actualiza nombre y descripción sin tocar el estado", async () => {
    const { cliente, updateLlamadas } = setupCliente({
      countNombre: 0,
      dataUpdate: [{ id_categoria: 2 }],
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(
      peticion("PUT", { nombre: "Vino", descripcion: "Vinos varios" }, "2"),
      parametros("2"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { id_categoria: 2 },
      mensaje: expect.stringMatching(/actualizada/i),
    });

    expect(updateLlamadas).toHaveLength(1);
    expect(updateLlamadas[0].payload).toMatchObject({
      nombre: "Vino",
      descripcion: "Vinos varios",
    });
    // El payload del UPDATE nunca incluye `estado`.
    expect(updateLlamadas[0].payload).not.toHaveProperty("estado");
  });

  it("ignora `estado` aunque el cliente lo envíe en el body", async () => {
    const { cliente, updateLlamadas } = setupCliente({
      countNombre: 0,
      dataUpdate: [{ id_categoria: 2 }],
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PUT(
      peticion(
        "PUT",
        { nombre: "Vino", descripcion: null, estado: "inactivo" },
        "2",
      ),
      parametros("2"),
    );

    expect(res.status).toBe(200);
    expect(updateLlamadas[0].payload).not.toHaveProperty("estado");
  });

  it("rechaza nombre vacío con 400 sin tocar la BD", async () => {
    const res = await PUT(
      peticion("PUT", { nombre: "" }, "2"),
      parametros("2"),
    );
    expect(res.status).toBe(400);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const res = await PUT(peticion("PUT", "esto no es json", "2"), parametros("2"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/i);
  });

  it("responde 401 si no hay sesión", async () => {
    mocks.clienteBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await PUT(
      peticion("PUT", { nombre: "Vino", descripcion: null }, "2"),
      parametros("2"),
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });
});

// =============================================================================
// PATCH /api/categorias/:id
// =============================================================================
describe("PATCH /api/categorias/:id — baja y reactivación", () => {
  it("rechaza dar de baja sin motivo y no llama a la RPC", async () => {
    const { cliente, rpcLlamadas } = setupCliente();
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PATCH(
      peticion("PATCH", { estado: "inactivo" }, "2"),
      parametros("2"),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/al menos 5 caracteres/i);
    expect(rpcLlamadas).toHaveLength(0);
  });

  it("rechaza un motivo de menos de 5 caracteres", async () => {
    const { cliente, rpcLlamadas } = setupCliente();
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PATCH(
      peticion("PATCH", { estado: "inactivo", motivo: "abc" }, "2"),
      parametros("2"),
    );

    expect(res.status).toBe(400);
    expect(rpcLlamadas).toHaveLength(0);
  });

  it("da de baja con un motivo válido y pasa el motivo a la RPC", async () => {
    const { cliente, rpcLlamadas } = setupCliente({
      dataRpc: { id_categoria: 2, estado: "inactivo" },
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PATCH(
      peticion(
        "PATCH",
        { estado: "inactivo", motivo: "Categoría obsoleta" },
        "2",
      ),
      parametros("2"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { id_categoria: 2, estado: "inactivo" },
      mensaje: expect.stringMatching(/desactivada/i),
    });

    expect(rpcLlamadas).toHaveLength(1);
    expect(rpcLlamadas[0].fn).toBe("cambiar_estado_categoria");
    expect(rpcLlamadas[0].args).toEqual({
      p_id_categoria: 2,
      p_estado: "inactivo",
      p_motivo: "Categoría obsoleta",
    });
  });

  it("reactiva sin motivo y envía p_motivo = null a la RPC", async () => {
    const { cliente, rpcLlamadas } = setupCliente({
      dataRpc: { id_categoria: 2, estado: "activo" },
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PATCH(
      peticion("PATCH", { estado: "activo" }, "2"),
      parametros("2"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { id_categoria: 2, estado: "activo" },
      mensaje: expect.stringMatching(/activada/i),
    });

    expect(rpcLlamadas[0].args).toEqual({
      p_id_categoria: 2,
      p_estado: "activo",
      p_motivo: null,
    });
  });

  it("propaga P0001 de la RPC como 400 conservando el mensaje", async () => {
    const { cliente } = setupCliente({
      errorRpc: {
        code: "P0001",
        message: "La categoría ya se encuentra en ese estado",
      },
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await PATCH(
      peticion("PATCH", { estado: "activo" }, "2"),
      parametros("2"),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "La categoría ya se encuentra en ese estado",
    );
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const res = await PATCH(peticion("PATCH", "esto no es json", "2"), parametros("2"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/i);
  });

  it("rechaza un ID inválido con 400 sin tocar la BD", async () => {
    const res = await PATCH(
      peticion("PATCH", { estado: "activo" }, "abc"),
      parametros("abc"),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/ID inválido/i);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("responde 401 si no hay sesión", async () => {
    mocks.clienteBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await PATCH(
      peticion("PATCH", { estado: "activo" }, "2"),
      parametros("2"),
    );
    expect(res.status).toBe(401);
  });
});
