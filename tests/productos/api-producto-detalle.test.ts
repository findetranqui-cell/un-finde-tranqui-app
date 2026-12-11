/**
 * UT-54 / UT-16: detalle y modificación de un producto.
 *
 * Ajustado en UT-27: el `PUT` ahora se apoya en `clienteSesionBackend()`
 * (importado directo desde `@/db/supabase/backend`) porque la RPC
 * `actualizar_producto_con_proveedores` necesita el JWT del usuario para
 * resolver `auth.uid()` internamente. Antes usaba `clienteBackend()`, que
 * podía devolver el admin client (service role) sin sesión.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { authMockAdmin, usuarioTablaMock } from "../auth-mock";

const getProducto = vi.fn();
const validarProducto = vi.fn();
const clienteSesionBackend = vi.fn();
const actualizarProducto = vi.fn();

const clienteMock = {
  cliente: true,
  auth: authMockAdmin,
  from: () => usuarioTablaMock(),
};

vi.mock("@/modules/productos/productos.queries", () => ({ getProducto }));
vi.mock("@/db/supabase/config", () => ({ supabaseConfigurado: true }));
vi.mock("@/db/supabase/backend", () => ({ clienteSesionBackend }));
vi.mock("@/modules/productos/productos.service", () => ({ validarProducto, actualizarProducto }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { GET, PUT } = await import("@/app/api/productos/[id]/route");
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: clienteMock });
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

  it("actualiza un producto válido usando el cliente con sesión", async () => {
    const input = { nombre: "Whisky actualizado" };
    validarProducto.mockReturnValue({ ok: true, status: 200, data: input });
    clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: clienteMock });
    actualizarProducto.mockResolvedValue({ ok: true, status: 200, data: { id_producto: 2 } });

    const response = await PUT(
      new NextRequest("http://localhost/api/productos/2", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
      parametros("2"),
    );

    expect(response.status).toBe(200);
    // UT-27: el PUT usa clienteSesionBackend (JWT) en lugar del admin client,
    // para que la RPC pueda resolver `auth.uid()` internamente.
    expect(clienteSesionBackend).toHaveBeenCalledTimes(1);
    expect(actualizarProducto).toHaveBeenCalledWith(clienteMock, 2, input);
  });

  it("responde 401 si no hay sesión (clienteSesionBackend devuelve error)", async () => {
    validarProducto.mockReturnValue({ ok: true, status: 200, data: { nombre: "X" } });
    clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const response = await PUT(
      new NextRequest("http://localhost/api/productos/2", {
        method: "PUT",
        body: JSON.stringify({ nombre: "X" }),
      }),
      parametros("2"),
    );

    expect(response.status).toBe(401);
    expect(actualizarProducto).not.toHaveBeenCalled();
  });
});
