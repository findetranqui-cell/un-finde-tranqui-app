import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { authMockAdmin, usuarioTablaMock } from "../auth-mock";

const validarEstadoProducto = vi.fn();
const clienteSesionBackend = vi.fn();
const actualizarEstadoProducto = vi.fn();

const clienteMock = {
  cliente: true,
  auth: authMockAdmin,
  from: () => usuarioTablaMock(),
};

vi.mock("@/db/supabase/config", () => ({ supabaseConfigurado: true }));
vi.mock("@/db/supabase/backend", () => ({ clienteSesionBackend }));
vi.mock("@/modules/productos/productos.service", () => ({
  validarEstadoProducto,
  actualizarEstadoProducto,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { PATCH } = await import("@/app/api/productos/[id]/estado/route");
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: clienteMock });
});

describe("PATCH /api/productos/:id/estado (UT-71)", () => {
  it("actualiza el estado del producto", async () => {
    validarEstadoProducto.mockReturnValue({ ok: true, status: 200, data: { estado: "inactivo" } });
    actualizarEstadoProducto.mockResolvedValue({
      ok: true,
      status: 200,
      data: { id_producto: 2, estado: "inactivo" },
    });

    const response = await PATCH(
      new NextRequest("http://localhost/api/productos/2/estado", {
        method: "PATCH",
        body: JSON.stringify({ estado: "inactivo" }),
      }),
      parametros("2"),
    );

    expect(response.status).toBe(200);
    expect(actualizarEstadoProducto).toHaveBeenCalledWith(clienteMock, 2, "inactivo");
  });

  it("rechaza un estado fuera del catálogo", async () => {
    validarEstadoProducto.mockReturnValue({ ok: false, status: 400, error: "Estado inválido" });

    const response = await PATCH(
      new NextRequest("http://localhost/api/productos/2/estado", {
        method: "PATCH",
        body: JSON.stringify({ estado: "pendiente" }),
      }),
      parametros("2"),
    );

    expect(response.status).toBe(400);
    expect(actualizarEstadoProducto).not.toHaveBeenCalled();
  });
});