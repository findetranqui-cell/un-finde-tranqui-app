/**
 * pruebas del endpoint /api/categorias.
 *
 * Se simula la capa de datos para no tocar Supabase. Se verifica:
 *  - que sin filtro devuelve el listado completo,
 *  - que con ?estado=activo devuelve solo las activas,
 *  - que responde 500 si la capa de datos falla.
 *
 * Correr con: npm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const categoriasMock = [
  { id_categoria: 1, nombre: "Vino", descripcion: null, estado: "activo" },
  { id_categoria: 2, nombre: "Whisky", descripcion: null, estado: "activo" },
  { id_categoria: 3, nombre: "Gin", descripcion: null, estado: "inactivo" },
];

vi.mock("@/modules/categorias/categorias.queries", () => ({
  getCategorias: vi.fn(async () => categoriasMock),
}));

const { GET } = await import("@/app/api/categorias/route");
const { getCategorias } = await import("@/modules/categorias/categorias.queries");

function peticion(query = "") {
  return new NextRequest(`http://localhost/api/categorias${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  (getCategorias as ReturnType<typeof vi.fn>).mockResolvedValue(categoriasMock);
});

describe("GET /api/categorias", () => {
  it("devuelve todas las categorías cuando no hay filtro", async () => {
    const res = await GET(peticion());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(3);
    expect(json.data.map((c: { nombre: string }) => c.nombre)).toEqual([
      "Vino",
      "Whisky",
      "Gin",
    ]);
  });

  it("con ?estado=activo devuelve solo las activas", async () => {
    const res = await GET(peticion("?estado=activo"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(2);
    expect(json.data.every((c: { estado: string }) => c.estado === "activo")).toBe(true);
  });

  it("responde 500 si la capa de datos falla", async () => {
    (getCategorias as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("boom"));
    const res = await GET(peticion());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("boom");
  });
});
