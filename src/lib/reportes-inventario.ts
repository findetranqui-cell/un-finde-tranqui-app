/**
 * UT-36 (indicadores de inventario) y UT-44 (cantidad total vendida de
 * productos): cálculos del módulo Reportes.
 *
 * Los cálculos son funciones puras (fáciles de probar); las funciones get*
 * solo traen los datos de Supabase y se los pasan.
 *
 * Criterios:
 *   * Inventario: solo productos ACTIVOS. El costo de un producto es el
 *     último precio de compra registrado con un proveedor (producto_proveedor);
 *     si no tiene ninguno, no suma al valor a costo y se cuenta aparte.
 *   * Ventas: solo ventas y detalles en estado "activo" (las anuladas no
 *     cuentan). Las fechas se interpretan en hora de Lima (UTC-5).
 *     "Ingresos" = lo cobrado: precio unitario × cantidad − descuento.
 */
import "server-only";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import { getProductos } from "./data";
import type { ProductoConCategoria } from "./types";

const redondear = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// UT-36: indicadores de inventario
// ---------------------------------------------------------------------------

export interface FilaCosto {
  id_producto: number;
  precio_compra: number | string;
  fecha_actualizacion: string;
}

export interface InventarioPorCategoria {
  categoria: string;
  productos: number;
  unidades: number;
  valorCosto: number;
  valorVenta: number;
  bajoMinimo: number;
}

export interface IndicadoresInventario {
  productosActivos: number;
  unidades: number;
  valorCosto: number;
  valorVenta: number;
  sinStock: number;
  bajoMinimo: number; // stock > 0 y ≤ mínimo
  sinCosto: number;
  porCategoria: InventarioPorCategoria[];
}

/** Último precio de compra por producto (por fecha de actualización). */
export function costoPorProducto(costos: FilaCosto[]): Map<number, number> {
  const fecha = new Map<number, string>();
  const costo = new Map<number, number>();
  for (const c of costos) {
    const anterior = fecha.get(c.id_producto);
    if (anterior === undefined || c.fecha_actualizacion > anterior) {
      fecha.set(c.id_producto, c.fecha_actualizacion);
      costo.set(c.id_producto, Number(c.precio_compra));
    }
  }
  return costo;
}

export function calcularIndicadoresInventario(
  productos: ProductoConCategoria[],
  costos: Map<number, number>,
): IndicadoresInventario {
  const activos = productos.filter((p) => p.estado === "activo");
  const categorias = new Map<string, InventarioPorCategoria>();
  const r: IndicadoresInventario = {
    productosActivos: activos.length,
    unidades: 0,
    valorCosto: 0,
    valorVenta: 0,
    sinStock: 0,
    bajoMinimo: 0,
    sinCosto: 0,
    porCategoria: [],
  };

  for (const p of activos) {
    const costo = costos.get(p.id_producto);
    const valorCosto = costo === undefined ? 0 : p.stock_actual * costo;
    const valorVenta = p.stock_actual * p.precio_venta;
    const bajo = p.stock_actual > 0 && p.stock_actual <= p.stock_minimo;

    r.unidades += p.stock_actual;
    r.valorCosto += valorCosto;
    r.valorVenta += valorVenta;
    if (p.stock_actual <= 0) r.sinStock += 1;
    if (bajo) r.bajoMinimo += 1;
    if (costo === undefined) r.sinCosto += 1;

    const c = categorias.get(p.categoria) ?? {
      categoria: p.categoria,
      productos: 0,
      unidades: 0,
      valorCosto: 0,
      valorVenta: 0,
      bajoMinimo: 0,
    };
    c.productos += 1;
    c.unidades += p.stock_actual;
    c.valorCosto += valorCosto;
    c.valorVenta += valorVenta;
    if (bajo || p.stock_actual <= 0) c.bajoMinimo += 1;
    categorias.set(p.categoria, c);
  }

  r.valorCosto = redondear(r.valorCosto);
  r.valorVenta = redondear(r.valorVenta);
  r.porCategoria = [...categorias.values()]
    .map((c) => ({ ...c, valorCosto: redondear(c.valorCosto), valorVenta: redondear(c.valorVenta) }))
    .sort((a, b) => b.valorVenta - a.valorVenta || a.categoria.localeCompare(b.categoria, "es"));
  return r;
}

export async function getIndicadoresInventario(): Promise<IndicadoresInventario> {
  const productos = await getProductos();
  let costos: FilaCosto[] = [];
  if (supabaseConfigurado) {
    const supabase = await createClient();
    const res = await supabase.from("producto_proveedor").select("id_producto, precio_compra, fecha_actualizacion");
    if (res.error) throw new Error(`Supabase (producto_proveedor): ${res.error.message}`);
    costos = (res.data ?? []) as FilaCosto[];
  }
  return calcularIndicadoresInventario(productos, costoPorProducto(costos));
}

// ---------------------------------------------------------------------------
// UT-44: cantidad total vendida por producto
// ---------------------------------------------------------------------------

export interface FiltroVendidos {
  desde: string; // YYYY-MM-DD (Lima)
  hasta: string; // YYYY-MM-DD (Lima), inclusive
  idCategoria?: number;
}

export interface FilaDetalleVendido {
  id_venta: number;
  id_producto: number;
  cantidad: number;
  precio_unitario: number | string;
  descuento_pct: number | string;
}

export interface ProductoVendido {
  id_producto: number;
  nombre: string;
  capacidad: string;
  categoria: string;
  unidades: number;
  ventas: number; // nº de comprobantes en los que aparece
  ingresos: number;
}

export interface ResumenVendidos {
  filas: ProductoVendido[];
  totalUnidades: number;
  totalIngresos: number;
  totalVentas: number; // comprobantes distintos
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Día de hoy en Lima (YYYY-MM-DD). */
export function hoyLima(ahora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

/**
 * Normaliza los filtros de la URL: por defecto el mes en curso; corrige
 * fechas inválidas y un rango invertido.
 */
export function normalizarFiltroVendidos(
  params: { desde?: string | string[]; hasta?: string | string[]; categoria?: string | string[] },
  ahora = new Date(),
): FiltroVendidos {
  const hoy = hoyLima(ahora);
  const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  let desde = FECHA.test(texto(params.desde)) ? texto(params.desde) : `${hoy.slice(0, 7)}-01`;
  let hasta = FECHA.test(texto(params.hasta)) ? texto(params.hasta) : hoy;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const idCategoria = Number(texto(params.categoria));
  return {
    desde,
    hasta,
    idCategoria: Number.isInteger(idCategoria) && idCategoria > 0 ? idCategoria : undefined,
  };
}

/** Límites del rango en UTC para consultar `venta.fecha` (timestamptz). */
export function rangoUtc(desde: string, hasta: string): { gte: string; lt: string } {
  const fin = new Date(`${hasta}T00:00:00-05:00`);
  fin.setUTCDate(fin.getUTCDate() + 1);
  return { gte: new Date(`${desde}T00:00:00-05:00`).toISOString(), lt: fin.toISOString() };
}

export function calcularVendidos(
  detalles: FilaDetalleVendido[],
  productos: ProductoConCategoria[],
  idCategoria?: number,
): ResumenVendidos {
  const porId = new Map(productos.map((p) => [p.id_producto, p]));
  const acumulado = new Map<number, { unidades: number; ingresos: number; ventas: Set<number> }>();
  const comprobantes = new Set<number>();

  for (const d of detalles) {
    const producto = porId.get(d.id_producto);
    if (idCategoria !== undefined && producto?.id_categoria !== idCategoria) continue;
    const a = acumulado.get(d.id_producto) ?? { unidades: 0, ingresos: 0, ventas: new Set<number>() };
    a.unidades += d.cantidad;
    a.ingresos += Number(d.precio_unitario) * d.cantidad * (1 - Number(d.descuento_pct) / 100);
    a.ventas.add(d.id_venta);
    acumulado.set(d.id_producto, a);
    comprobantes.add(d.id_venta);
  }

  const filas: ProductoVendido[] = [...acumulado.entries()]
    .map(([id, a]) => {
      const p = porId.get(id);
      return {
        id_producto: id,
        nombre: p?.nombre ?? `Producto #${id}`,
        capacidad: p?.capacidad ?? "",
        categoria: p?.categoria ?? "—",
        unidades: a.unidades,
        ventas: a.ventas.size,
        ingresos: redondear(a.ingresos),
      };
    })
    .sort((a, b) => b.unidades - a.unidades || b.ingresos - a.ingresos || a.nombre.localeCompare(b.nombre, "es"));

  return {
    filas,
    totalUnidades: filas.reduce((s, f) => s + f.unidades, 0),
    totalIngresos: redondear(filas.reduce((s, f) => s + f.ingresos, 0)),
    totalVentas: comprobantes.size,
  };
}

interface FilaVentaConDetalle {
  id_venta: number;
  detalle_venta: (Omit<FilaDetalleVendido, "id_venta"> & { estado: string })[];
}

export async function getCantidadVendida(filtro: FiltroVendidos): Promise<ResumenVendidos> {
  const productos = await getProductos();
  if (!supabaseConfigurado) return calcularVendidos([], productos, filtro.idCategoria);

  const { gte, lt } = rangoUtc(filtro.desde, filtro.hasta);
  const supabase = await createClient();

  // PostgREST limita las filas por respuesta: se pide por páginas.
  const POR_PAGINA = 1000;
  const ventas: FilaVentaConDetalle[] = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const res = await supabase
      .from("venta")
      .select("id_venta, detalle_venta(id_producto, cantidad, precio_unitario, descuento_pct, estado)")
      .eq("estado", "activo")
      .gte("fecha", gte)
      .lt("fecha", lt)
      .order("id_venta")
      .range(desde, desde + POR_PAGINA - 1);
    if (res.error) throw new Error(`Supabase (venta): ${res.error.message}`);
    const pagina = (res.data ?? []) as unknown as FilaVentaConDetalle[];
    ventas.push(...pagina);
    if (pagina.length < POR_PAGINA) break;
  }

  const detalles = ventas.flatMap((v) =>
    (v.detalle_venta ?? [])
      .filter((d) => d.estado === "activo")
      .map((d) => ({ ...d, id_venta: v.id_venta })),
  );
  return calcularVendidos(detalles, productos, filtro.idCategoria);
}
