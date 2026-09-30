import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getProducto = vi.fn();
const validarProducto = vi.fn();
const clienteBackend = vi.fn();
const actualizarProducto = vi.fn();

vi.mock("@/lib/data", () => ({ getProducto }));
vi.mock("@/lib/supabase/config", () => ({ supabaseConfigurado: true }));
vi.mock("@/lib/productos", () => ({ validarProducto, clienteBackend, actualizarProducto }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { GET, PUT } = await import("@/app/api/productos/[id]/route");
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET y PUT /api/productos/:id (UT-58 y UT-68)", () => {
  it("devuelve el detalle con categoría y proveedores", async () => {
    getProducto.mockResolvedValue({
      id_producto: 2,
      nombre: "Pisco Queirolo",
      categoria: "Pisco",
      proveedores: [{ id_proveedor: 4, nombre: "Proveedor Sur", precio_compra: 30 }],
    });

    const response = await GET(new NextRequest("http://localhost/api/productos/2"), parametros("2"));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: { categoria: "Pisco", proveedores: [{ nombre: "Proveedor Sur" }] },
    });
  });

  it("informa 404 cuando el producto no existe", async () => {
    getProducto.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/api/productos/999"), parametros("999"));

    expect(response.status).toBe(404);
  });

  it("actualiza un producto válido", async () => {
    const input = { nombre: "Whisky actualizado" };
    validarProducto.mockReturnValue({ ok: true, status: 200, data: input });
    clienteBackend.mockResolvedValue({ ok: true, status: 200, data: { cliente: true } });
    actualizarProducto.mockResolvedValue({ ok: true, status: 200, data: { id_producto: 2 } });

    const response = await PUT(
      new NextRequest("http://localhost/api/productos/2", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
      parametros("2"),
    );

    expect(response.status).toBe(200);
    expect(actualizarProducto).toHaveBeenCalledWith({ cliente: true }, 2, input);
  });
});
