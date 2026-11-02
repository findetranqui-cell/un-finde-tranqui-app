/**
 * UT-36 (indicadores de inventario) y UT-44 (cantidad total vendida):
 * pruebas de los cálculos de src/lib/reportes-inventario.ts.
 *
 * Correr con: pnpm test
 */
import { describe, expect, it, vi } from "vitest";
import type { ProductoConCategoria } from "@/lib/types";

vi.mock("@/lib/data", () => ({ getProductos: vi.fn(async () => []) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const {
  calcularIndicadoresInventario,
  calcularVendidos,
  costoPorProducto,
  normalizarFiltroVendidos,
  rangoUtc,
} = await import("@/lib/reportes-inventario");

function producto(p: Partial<ProductoConCategoria> & { id_producto: number }): ProductoConCategoria {
  return {
    id_categoria: 1,
    categoria: "Vino",
    nombre: `P${p.id_producto}`,
    marca: "M",
    capacidad: "750 ml",
    anada: 2024,
    stock_actual: 10,
    stock_minimo: 5,
    precio_venta: 50,
    estado: "activo",
    ...p,
  };
}

describe("UT-36: indicadores de inventario", () => {
  const productos = [
    producto({ id_producto: 1, stock_actual: 10, precio_venta: 50 }),
    producto({ id_producto: 2, stock_actual: 3, stock_minimo: 5, precio_venta: 20 }),
    producto({ id_producto: 3, stock_actual: 0, precio_venta: 100, id_categoria: 2, categoria: "Pisco" }),
    producto({ id_producto: 4, stock_actual: 99, estado: "inactivo" }),
  ];
  const costos = costoPorProducto([
    { id_producto: 1, precio_compra: "30", fecha_actualizacion: "2026-09-01" },
    { id_producto: 1, precio_compra: "32.5", fecha_actualizacion: "2026-10-15" },
    { id_producto: 2, precio_compra: 12, fecha_actualizacion: "2026-10-01" },
  ]);
  const ind = calcularIndicadoresInventario(productos, costos);

  it("usa el último precio de compra como costo", () => {
    expect(costos.get(1)).toBe(32.5);
  });

  it("solo cuenta productos activos", () => {
    expect(ind.productosActivos).toBe(3);
    expect(ind.unidades).toBe(13);
  });

  it("calcula el valor a costo y a precio de venta", () => {
    expect(ind.valorCosto).toBe(10 * 32.5 + 3 * 12);
    expect(ind.valorVenta).toBe(10 * 50 + 3 * 20);
  });

  it("separa sin stock, bajo mínimo y sin costo", () => {
    expect(ind.sinStock).toBe(1);
    expect(ind.bajoMinimo).toBe(1);
    expect(ind.sinCosto).toBe(1);
  });

  it("agrupa por categoría ordenado por valor de venta", () => {
    expect(ind.porCategoria.map((c) => c.categoria)).toEqual(["Vino", "Pisco"]);
    expect(ind.porCategoria[0]).toMatchObject({ productos: 2, unidades: 13, bajoMinimo: 1 });
    expect(ind.porCategoria[1]).toMatchObject({ productos: 1, unidades: 0, bajoMinimo: 1 });
  });
});

describe("UT-44: cantidad total vendida", () => {
  const productos = [
    producto({ id_producto: 1, nombre: "Malbec" }),
    producto({ id_producto: 2, nombre: "Quebranta", id_categoria: 2, categoria: "Pisco" }),
  ];
  const detalles = [
    { id_venta: 10, id_producto: 1, cantidad: 2, precio_unitario: "50", descuento_pct: "0" },
    { id_venta: 10, id_producto: 2, cantidad: 1, precio_unitario: 80, descuento_pct: 10 },
    { id_venta: 11, id_producto: 2, cantidad: 4, precio_unitario: 80, descuento_pct: 0 },
  ];

  it("suma unidades e ingresos por producto y ordena de mayor a menor", () => {
    const r = calcularVendidos(detalles, productos);
    expect(r.filas.map((f) => [f.nombre, f.unidades, f.ventas])).toEqual([
      ["Quebranta", 5, 2],
      ["Malbec", 2, 1],
    ]);
    expect(r.filas[0].ingresos).toBe(72 + 320);
    expect(r.totalUnidades).toBe(7);
    expect(r.totalVentas).toBe(2);
    expect(r.totalIngresos).toBe(100 + 72 + 320);
  });

  it("filtra por categoría", () => {
    const r = calcularVendidos(detalles, productos, 1);
    expect(r.filas).toHaveLength(1);
    expect(r.totalUnidades).toBe(2);
    expect(r.totalVentas).toBe(1);
  });

  it("sin ventas devuelve totales en cero", () => {
    expect(calcularVendidos([], productos)).toEqual({ filas: [], totalUnidades: 0, totalIngresos: 0, totalVentas: 0 });
  });

  it("por defecto filtra el mes en curso (hora de Lima)", () => {
    // 1 nov 2026 02:00 UTC = 31 oct 2026 21:00 en Lima
    const f = normalizarFiltroVendidos({}, new Date("2026-11-01T02:00:00Z"));
    expect(f).toEqual({ desde: "2026-10-01", hasta: "2026-10-31", idCategoria: undefined });
  });

  it("corrige fechas inválidas, rango invertido y categoría inválida", () => {
    const ahora = new Date("2026-11-02T15:00:00Z");
    expect(normalizarFiltroVendidos({ desde: "2026-11-10", hasta: "2026-11-01", categoria: "2" }, ahora)).toEqual({
      desde: "2026-11-01",
      hasta: "2026-11-10",
      idCategoria: 2,
    });
    expect(normalizarFiltroVendidos({ desde: "ayer", categoria: "abc" }, ahora)).toEqual({
      desde: "2026-11-01",
      hasta: "2026-11-02",
      idCategoria: undefined,
    });
  });

  it("convierte el rango de Lima a UTC incluyendo el día final completo", () => {
    expect(rangoUtc("2026-11-01", "2026-11-02")).toEqual({
      gte: "2026-11-01T05:00:00.000Z",
      lt: "2026-11-03T05:00:00.000Z",
    });
  });
});
