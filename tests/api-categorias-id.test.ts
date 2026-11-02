/**
 * UT-11 (modificar categoría) y UT-297 (dar de baja categoría):
 * pruebas de PUT y PATCH /api/categorias/:id y del schema de estado.
 *
 * Solo se sustituyen la sesión y el cliente de Supabase por un doble en
 * memoria; las reglas reales de src/lib/categorias.ts se ejecutan tal cual.
 *
 * Correr con: pnpm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  clienteBackend: vi.fn(),
  clienteSesionBackend: vi.fn(),
  supabaseConfigurado: { valor: true },
}));

vi.mock("@/lib/supabase/backend", () => ({
  clienteBackend: mocks.clienteBackend,
  clienteSesionBackend: mocks.clienteSesionBackend,
}));
vi.mock("@/lib/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { PUT, PATCH } = await import("@/app/api/categorias/[id]/route");
const { estadoCategoriaSchema } = await import("@/lib/validations");

// -----------------------------------------------------------------------------
// Doble del cliente: cada cadena .from(tabla)... se registra y, al hacer
// await, se resuelve con la respuesta que indique `responder`.
// -----------------------------------------------------------------------------
type Op = { metodo: string; args: unknown[] };
type Llamada = { tabla: string; ops: Op[] };
type Respuesta = { data?: unknown; count?: number | null; error?: { code?: string; message: string } | null };

type Rpc = { fn: string; args: Record<string, unknown> };

function setupCliente(responder: (llamada: Llamada) => Respuesta, responderRpc?: (rpc: Rpc) => Respuesta) {
  const llamadas: Llamada[] = [];
  const rpcs: Rpc[] = [];
  const cliente = {
    async rpc(fn: string, args: Record<string, unknown>) {
      rpcs.push({ fn, args });
      return { data: null, error: null, ...responderRpc?.({ fn, args }) };
    },
    from(tabla: string) {
      const llamada: Llamada = { tabla, ops: [] };
      llamadas.push(llamada);
      const builder: Record<string, unknown> = {};
      for (const metodo of ["select", "insert", "update", "delete", "eq", "neq", "ilike", "single"]) {
        builder[metodo] = (...args: unknown[]) => {
          llamada.ops.push({ metodo, args });
          return builder;
        };
      }
      builder.then = (resolve: (r: Respuesta) => unknown) =>
        resolve({ data: null, count: null, error: null, ...responder(llamada) });
      return builder;
    },
  };
  mocks.clienteBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });
  mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });
  return Object.assign(llamadas, { rpcs });
}

const usa = (l: Llamada, metodo: string) => l.ops.some((o) => o.metodo === metodo);
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

function peticion(metodo: string, body?: unknown) {
  return new NextRequest("http://localhost/api/categorias/1", {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

const valida = { nombre: "Pisco", descripcion: "Quebranta y acholado", estado: "activo" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.supabaseConfigurado.valor = true;
});

// -----------------------------------------------------------------------------
// UT-11: PUT
// -----------------------------------------------------------------------------
describe("PUT /api/categorias/:id (UT-11)", () => {
  it("actualiza la categoría y excluye su propio id al validar el nombre", async () => {
    const llamadas = setupCliente((l) => (usa(l, "update") ? { data: [{ id_categoria: 1 }] } : { count: 0 }));

    const res = await PUT(peticion("PUT", valida), parametros("1"));
    expect(res.status).toBe(200);
    expect((await res.json()).mensaje).toBe("Categoría actualizada correctamente");

    const unicidad = llamadas.find((l) => usa(l, "ilike"))!;
    expect(unicidad.ops).toContainEqual({ metodo: "neq", args: ["id_categoria", 1] });
    const update = llamadas.find((l) => usa(l, "update"))!;
    expect(update.ops.find((o) => o.metodo === "update")!.args[0]).toMatchObject({ nombre: "Pisco" });
  });

  it("responde 409 si otro registro ya usa el nombre y no actualiza", async () => {
    const llamadas = setupCliente(() => ({ count: 1 }));
    const res = await PUT(peticion("PUT", valida), parametros("1"));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Ya existe una categoría con ese nombre");
    expect(llamadas.some((l) => usa(l, "update"))).toBe(false);
  });

  it("responde 404 si la categoría no existe", async () => {
    setupCliente((l) => (usa(l, "update") ? { data: [] } : { count: 0 }));
    const res = await PUT(peticion("PUT", valida), parametros("99"));
    expect(res.status).toBe(404);
  });

  it("responde 400 con datos inválidos sin tocar la BD", async () => {
    const res = await PUT(peticion("PUT", { ...valida, nombre: "" }), parametros("1"));
    expect(res.status).toBe(400);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("responde 400 con un id inválido o cuerpo no JSON", async () => {
    expect((await PUT(peticion("PUT", valida), parametros("abc"))).status).toBe(400);
    expect((await PUT(peticion("PUT", "{no json"), parametros("1"))).status).toBe(400);
  });

  it("responde 401 sin sesión", async () => {
    mocks.clienteBackend.mockResolvedValue({ ok: false, status: 401, error: "Debes iniciar sesión" });
    const res = await PUT(peticion("PUT", valida), parametros("1"));
    expect(res.status).toBe(401);
  });
});

// -----------------------------------------------------------------------------
// UT-297: PATCH (dar de baja con motivo / reactivar)
// -----------------------------------------------------------------------------
describe("PATCH /api/categorias/:id (UT-297)", () => {
  const exito = ({ args }: Rpc) => ({ data: { id_categoria: args.p_id_categoria, estado: args.p_estado } });

  it("da de baja con motivo usando la RPC con auditoría y el cliente con sesión", async () => {
    const { rpcs } = setupCliente(() => ({}), exito);
    const res = await PATCH(peticion("PATCH", { estado: "inactivo", motivo: "  Ya no se vende  " }), parametros("3"));
    expect(res.status).toBe(200);
    expect((await res.json()).mensaje).toBe("Categoría dada de baja correctamente");
    expect(rpcs).toEqual([
      { fn: "cambiar_estado_categoria", args: { p_id_categoria: 3, p_estado: "inactivo", p_motivo: "Ya no se vende" } },
    ]);
    expect(mocks.clienteSesionBackend).toHaveBeenCalled();
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });

  it("reactiva sin motivo", async () => {
    const { rpcs } = setupCliente(() => ({}), exito);
    const res = await PATCH(peticion("PATCH", { estado: "activo" }), parametros("3"));
    expect(res.status).toBe(200);
    expect((await res.json()).mensaje).toBe("Categoría reactivada correctamente");
    expect(rpcs[0].args.p_motivo).toBeNull();
  });

  it("responde 400 si se da de baja sin motivo, sin llamar a la BD", async () => {
    const res = await PATCH(peticion("PATCH", { estado: "inactivo", motivo: "x" }), parametros("3"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Indica un motivo de al menos 5 caracteres");
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("traduce las excepciones de la RPC a respuestas claras", async () => {
    setupCliente(() => ({}), () => ({ error: { code: "P0001", message: "La categoría ya se encuentra en ese estado" } }));
    let res = await PATCH(peticion("PATCH", { estado: "activo" }), parametros("3"));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("La categoría ya se encuentra en ese estado");

    setupCliente(() => ({}), () => ({ error: { code: "P0001", message: "La categoría no existe" } }));
    res = await PATCH(peticion("PATCH", { estado: "activo" }), parametros("99"));
    expect(res.status).toBe(404);
  });

  it("responde 401 sin sesión", async () => {
    mocks.clienteSesionBackend.mockResolvedValue({ ok: false, status: 401, error: "Debes iniciar sesión" });
    const res = await PATCH(peticion("PATCH", { estado: "inactivo", motivo: "Sin ventas" }), parametros("3"));
    expect(res.status).toBe(401);
  });

  it("en modo datos de prueba no llama a Supabase", async () => {
    mocks.supabaseConfigurado.valor = false;
    const res = await PATCH(peticion("PATCH", { estado: "inactivo", motivo: "Sin ventas" }), parametros("3"));
    expect(res.status).toBe(200);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });
});

describe("estadoCategoriaSchema (UT-297)", () => {
  it("exige un motivo de al menos 5 caracteres al dar de baja", () => {
    expect(estadoCategoriaSchema.safeParse({ estado: "inactivo" }).success).toBe(false);
    expect(estadoCategoriaSchema.safeParse({ estado: "inactivo", motivo: "   ab  " }).success).toBe(false);
  });

  it("acepta una baja con motivo válido y una reactivación sin motivo", () => {
    expect(estadoCategoriaSchema.safeParse({ estado: "inactivo", motivo: "Sin ventas" }).success).toBe(true);
    expect(estadoCategoriaSchema.safeParse({ estado: "activo" }).success).toBe(true);
  });

  it("rechaza motivos de más de 255 caracteres", () => {
    expect(estadoCategoriaSchema.safeParse({ estado: "inactivo", motivo: "a".repeat(256) }).success).toBe(false);
  });
});
