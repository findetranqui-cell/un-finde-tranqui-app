/**
 * UT-74 / UT-75 / UT-76: pruebas del endpoint POST /api/categorias.
 *
 * Solo se sustituyen las dependencias externas (sesión y cliente Supabase)
 * por dobles en memoria. Las reglas de negocio reales — validarCategoria,
 * nombreDisponible, crearCategoria, errorBD — se ejecutan tal cual.
 *
 * Casos cubiertos:
 *   - Camino feliz (201) y forma del cuerpo insertado.
 *   - Normalización: trim del nombre y descripción vacía → null.
 *   - Validaciones Zod (400) sin tocar la BD.
 *   - Cuerpo no JSON (400).
 *   - Sesión ausente (401).
 *   - Regla de unicidad (409) sin insertar.
 *   - Modo datos de prueba (sin Supabase) sin llamar a clienteBackend.
 *
 * Correr con: pnpm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { authMockAdmin, usuarioTablaMock } from "../auth-mock";

// -----------------------------------------------------------------------------
// Mocks (hoisted, por orden de evaluación de vi.mock)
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

const { POST } = await import("@/app/api/categorias/route");

// -----------------------------------------------------------------------------
// Doble en memoria del cliente de Supabase
//
// Reconoce las dos cadenas que usa el endpoint:
//   .from("categoria").select(...).ilike(...)[.neq(...)]  → { count, error }  (awaitable)
//   .from("categoria").insert(input).select().single()    → { data, error }
// -----------------------------------------------------------------------------
type OpcionesCliente = {
  /** Filas que devolverá la comprobación de unicidad. 0 = nombre libre. */
  countNombre?: number;
  /** Si se define, la inserción devuelve este error en lugar de éxito. */
  errorInsert?: { code?: string; message: string } | null;
};

function setupCliente(opciones: OpcionesCliente = {}) {
  const inserts: { tabla: string; input: Record<string, unknown> }[] = [];
  const selects: { tabla: string; filtros: { col: string; val: unknown }[] }[] = [];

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
              selects.push({ tabla, filtros });
              const resultado = { count: opciones.countNombre ?? 0, error: null };
              return Promise.resolve(resultado).then(onF, onR);
            },
          };
          return builder;
        },
        insert(input: Record<string, unknown>) {
          inserts.push({ tabla, input });
          return {
            select: () => ({
              single: async () => {
                if (opciones.errorInsert) return { data: null, error: opciones.errorInsert };
                return { data: { id_categoria: 42 }, error: null };
              },
            }),
          };
        },
      };
    },
  };

  return { cliente, inserts, selects };
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function peticion(body: unknown) {
  return new NextRequest("http://localhost/api/categorias", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const categoriaValida = { nombre: "Vino", descripcion: "Vinos varios" };

beforeEach(() => {
  mocks.clienteBackend.mockReset();
  mocks.supabaseConfigurado.valor = true;
});

// -----------------------------------------------------------------------------
// Pruebas
// -----------------------------------------------------------------------------
describe("POST /api/categorias (UT-74, UT-75, UT-76)", () => {
  it("registra una categoría válida y devuelve 201 con el formato esperado", async () => {
    const { cliente, inserts, selects } = setupCliente();
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion(categoriaValida));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      data: { id_categoria: 42 },
      mensaje: "Categoría registrada correctamente",
    });

    expect(selects).toHaveLength(1);
    expect(selects[0].tabla).toBe("categoria");
    expect(inserts).toHaveLength(1);
    expect(inserts[0].input).toEqual({
      nombre: "Vino",
      descripcion: "Vinos varios",
      estado: "activo",
    });
  });

  it("aplica trim al nombre antes de insertar", async () => {
    const { cliente, inserts } = setupCliente();
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion({ nombre: "   Vino   " }));

    expect(res.status).toBe(201);
    expect(inserts[0].input.nombre).toBe("Vino");
  });

  it("convierte una descripción vacía en null", async () => {
    const { cliente, inserts } = setupCliente();
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion({ nombre: "Vino", descripcion: "" }));

    expect(res.status).toBe(201);
    expect(inserts[0].input.descripcion).toBeNull();
  });

  it("rechaza un nombre vacío con 400 y no inserta", async () => {
    const res = await POST(peticion({ nombre: "" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/nombre/i);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("rechaza un nombre de una sola letra con 400", async () => {
    const res = await POST(peticion({ nombre: "A" }));
    expect(res.status).toBe(400);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("rechaza un nombre de más de 80 caracteres con 400", async () => {
    const res = await POST(peticion({ nombre: "x".repeat(81) }));
    expect(res.status).toBe(400);
  });

  it("rechaza una descripción de más de 500 caracteres con 400", async () => {
    const res = await POST(peticion({ nombre: "Vino", descripcion: "x".repeat(501) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/500/);
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const res = await POST(peticion("esto no es json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/i);
  });

  it("responde 401 si no hay sesión y no inserta nada", async () => {
    mocks.clienteBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await POST(peticion(categoriaValida));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });

  it("responde 409 si el nombre ya existe y no inserta", async () => {
    const { cliente, inserts } = setupCliente({ countNombre: 1 });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion(categoriaValida));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Ya existe/i);
    expect(inserts).toHaveLength(0);
  });

  it("propaga 409 si el índice único de la BD rechaza la inserción", async () => {
    const { cliente } = setupCliente({
      errorInsert: { code: "23505", message: "duplicate key value violates unique constraint" },
    });
    mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await POST(peticion(categoriaValida));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Ya existe/i);
  });

  it("en modo datos de prueba responde 201 sin consultar la base", async () => {
    mocks.supabaseConfigurado.valor = false;

    const res = await POST(peticion(categoriaValida));
    expect(res.status).toBe(201);
    expect((await res.json()).mensaje).toMatch(/modo prueba/i);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });
});
