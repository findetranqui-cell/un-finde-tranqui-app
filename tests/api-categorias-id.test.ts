/**
 * UT-11 (modificar categoría) y UT-297 (dar de baja categoría):
 * pruebas de PUT y DELETE /api/categorias/:id.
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
  supabaseConfigurado: { valor: true },
}));

vi.mock("@/lib/supabase/backend", () => ({ clienteBackend: mocks.clienteBackend }));
vi.mock("@/lib/supabase/config", () => ({
  get supabaseConfigurado() {
    return mocks.supabaseConfigurado.valor;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { PUT, DELETE } = await import("@/app/api/categorias/[id]/route");

// -----------------------------------------------------------------------------
// Doble del cliente: cada cadena .from(tabla)... se registra y, al hacer
// await, se resuelve con la respuesta que indique `responder`.
// -----------------------------------------------------------------------------
type Op = { metodo: string; args: unknown[] };
type Llamada = { tabla: string; ops: Op[] };
type Respuesta = { data?: unknown; count?: number | null; error?: { code?: string; message: string } | null };

function setupCliente(responder: (llamada: Llamada) => Respuesta) {
  const llamadas: Llamada[] = [];
  const cliente = {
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
  return llamadas;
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
// UT-297: DELETE
// -----------------------------------------------------------------------------
describe("DELETE /api/categorias/:id (UT-297)", () => {
  it("da de baja una categoría sin productos", async () => {
    const llamadas = setupCliente((l) =>
      l.tabla === "producto" ? { count: 0 } : { data: [{ id_categoria: 3 }] },
    );
    const res = await DELETE(peticion("DELETE"), parametros("3"));
    expect(res.status).toBe(200);
    expect((await res.json()).mensaje).toBe("Categoría dada de baja correctamente");

    const borrado = llamadas.find((l) => l.tabla === "categoria")!;
    expect(usa(borrado, "delete")).toBe(true);
    expect(borrado.ops).toContainEqual({ metodo: "eq", args: ["id_categoria", 3] });
  });

  it("responde 409 si la categoría tiene productos y no borra", async () => {
    const llamadas = setupCliente((l) => (l.tabla === "producto" ? { count: 4 } : { data: [] }));
    const res = await DELETE(peticion("DELETE"), parametros("3"));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("4 producto(s)");
    expect(llamadas.some((l) => usa(l, "delete"))).toBe(false);
  });

  it("traduce la violación de FK (23503) a 409", async () => {
    setupCliente((l) =>
      l.tabla === "producto" ? { count: 0 } : { error: { code: "23503", message: "fk violation" } },
    );
    const res = await DELETE(peticion("DELETE"), parametros("3"));
    expect(res.status).toBe(409);
    expect((await res.json()).error).not.toContain("fk");
  });

  it("responde 404 si la categoría no existe", async () => {
    setupCliente((l) => (l.tabla === "producto" ? { count: 0 } : { data: [] }));
    expect((await DELETE(peticion("DELETE"), parametros("99"))).status).toBe(404);
  });

  it("responde 400 con un id inválido", async () => {
    expect((await DELETE(peticion("DELETE"), parametros("0"))).status).toBe(400);
  });

  it("responde 401 sin sesión", async () => {
    mocks.clienteBackend.mockResolvedValue({ ok: false, status: 401, error: "Debes iniciar sesión" });
    expect((await DELETE(peticion("DELETE"), parametros("3"))).status).toBe(401);
  });

  it("en modo datos de prueba no llama a Supabase", async () => {
    mocks.supabaseConfigurado.valor = false;
    const res = await DELETE(peticion("DELETE"), parametros("3"));
    expect(res.status).toBe(200);
    expect(mocks.clienteBackend).not.toHaveBeenCalled();
  });
});
