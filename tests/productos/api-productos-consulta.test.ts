import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getProductosPaginados = vi.fn();

vi.mock("@/modules/productos/productos.queries", () => ({ getProductosPaginados }));

const { GET } = await import("@/app/api/productos/route");

beforeEach(() => {
  vi.clearAllMocks();
  getProductosPaginados.mockResolvedValue({ data: [{ id_producto: 8, nombre: "Pisco" }], total: 12 });
});

describe("GET /api/productos (UT-57)", () => {
  it("aplica filtros y devuelve metadatos de paginación", async () => {
    const request = new NextRequest(
      "http://localhost/api/productos?pagina=2&limite=5&busqueda=pisco&id_categoria=3&estado=activo",
    );

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(getProductosPaginados).toHaveBeenCalledWith({
      pagina: 2,
      limite: 5,
      busqueda: "pisco",
      idCategoria: 3,
      estado: "activo",
    });
    expect(await response.json()).toMatchObject({
      data: [{ id_producto: 8 }],
      paginacion: { pagina: 2, limite: 5, total: 12, total_paginas: 3 },
    });
  });

  it("rechaza valores inválidos antes de consultar", async () => {
    const response = await GET(new NextRequest("http://localhost/api/productos?pagina=0&estado=borrador"));

    expect(response.status).toBe(400);
    expect(getProductosPaginados).not.toHaveBeenCalled();
  });
});
