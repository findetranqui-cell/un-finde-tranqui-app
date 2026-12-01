/**
 * Consultas de lectura — dashboard. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check, type RelacionSimple, unico } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import { getProductosActivos } from "@/modules/productos/productos.queries";
import type { ProductoConCategoria } from "@/modules/productos/productos.types";
// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export interface MovimientoDia {
  fecha: string; // YYYY-MM-DD (día en hora de Lima)
  dia: string; // etiqueta corta "dd/mm"
  entradas: number; // unidades
  salidas: number; // unidades
  mermas: number; // unidades
}

export interface ResumenDashboard {
  stockTotal: number;
  productosBajoMinimo: number;
  movimientos30Dias: number;
  alertasActivas: number;
  movimientosPorDia: MovimientoDia[];
  productosReposicion: ProductoReposicion[];
}

export interface SugerenciaCompra {
  id_proveedor: number;
  proveedor: string;
  precio_compra: number;
}

export type ProductoReposicion = ProductoConCategoria & {
  cantidad_sugerida: number;
  sugerencia_compra: SugerenciaCompra | null;
};

type FilaSugerenciaCompra = {
  id_producto: number;
  id_proveedor: number;
  precio_compra: number | string;
  fecha_actualizacion?: string | null;
  proveedor: RelacionSimple<{ id_proveedor: number; nombre: string; estado: string }>;
};

async function getSugerenciasCompra(idsProducto: number[]): Promise<Map<number, SugerenciaCompra>> {
  const resultado = new Map<number, SugerenciaCompra>();
  if (!supabaseConfigurado || idsProducto.length === 0) return resultado;

  const supabase = await createClient();
  const res = await supabase
    .from("producto_proveedor")
    .select("id_producto, id_proveedor, precio_compra, fecha_actualizacion, proveedor(id_proveedor, nombre, estado)")
    .in("id_producto", idsProducto);
  if (res.error) {
    if (res.error.code === "PGRST205" || res.error.code === "42P01") return resultado;
    throw new Error(`Supabase (producto_proveedor): ${res.error.message}`);
  }

  const filas = (res.data ?? []) as unknown as FilaSugerenciaCompra[];
  for (const fila of filas) {
    const proveedor = unico(fila.proveedor);
    if (!proveedor || proveedor.estado !== "activo") continue;
    const actual = resultado.get(fila.id_producto);
    const candidato: SugerenciaCompra = {
      id_proveedor: fila.id_proveedor,
      proveedor: proveedor.nombre,
      precio_compra: Number(fila.precio_compra),
    };
    // Se propone el costo más bajo; en empate se conserva el primero recibido.
    if (!actual || candidato.precio_compra < actual.precio_compra) resultado.set(fila.id_producto, candidato);
  }
  return resultado;
}

const ZONA = "America/Lima";
const DIAS_GRAFICO = 30;

/**
 * Las columnas fecha son "timestamp" (sin zona) y las RPC guardan en UTC.
 * Sin la Z, new Date() las lee como hora local y los movimientos de la tarde
 * se iban al día siguiente (y desaparecían del gráfico).
 */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

/** "YYYY-MM-DD" del instante dado, en hora de Lima. */
function diaLima(fecha: Date) {
  return fecha.toLocaleDateString("en-CA", { timeZone: ZONA });
}

type FilaMov = { tipo: string; fecha: string; cantidad: number };
type FilaMerma = { fecha: string; cantidad: number };

function agruparPorDia(movs: FilaMov[], mermas: FilaMerma[]): MovimientoDia[] {
  const dias = new Map<string, MovimientoDia>();
  for (let i = DIAS_GRAFICO - 1; i >= 0; i--) {
    const fecha = diaLima(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
    const [, mes, dia] = fecha.split("-");
    dias.set(fecha, { fecha, dia: `${dia}/${mes}`, entradas: 0, salidas: 0, mermas: 0 });
  }
  for (const m of movs) {
    const d = dias.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (!d) continue;
    if (m.tipo === "entrada") d.entradas += Number(m.cantidad) || 0;
    else d.salidas += Number(m.cantidad) || 0;
  }
  for (const m of mermas) {
    const d = dias.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (d) d.mermas += Number(m.cantidad) || 0;
  }
  return [...dias.values()];
}

export async function getResumenDashboard(): Promise<ResumenDashboard> {
  const productos = await getProductosActivos();
  const bajoMinimo = productos
    .filter((p) => p.stock_actual <= p.stock_minimo)
    .sort((a, b) => a.stock_actual / (a.stock_minimo || 1) - b.stock_actual / (b.stock_minimo || 1));
  const sugerencias = await getSugerenciasCompra(bajoMinimo.map((p) => p.id_producto));
  const productosReposicion: ProductoReposicion[] = bajoMinimo.map((p) => ({
    ...p,
    cantidad_sugerida: Math.max(p.stock_minimo - p.stock_actual, 1),
    sugerencia_compra: sugerencias.get(p.id_producto) ?? null,
  }));

  // Un día de margen para no perder el borde por la zona horaria
  const desde = new Date(Date.now() - (DIAS_GRAFICO + 1) * 24 * 60 * 60 * 1000).toISOString();
  const hace30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  let movimientos30Dias: number;
  let movs: FilaMov[];
  let mermas: FilaMerma[];
  let alertasActivas: number;

  if (!supabaseConfigurado) {
    movimientos30Dias = mock.movimientos.filter((m) => m.fecha >= hace30).length;
    movs = mock.movimientos;
    mermas = [];
    alertasActivas = bajoMinimo.length;
  } else {
    const supabase = await createClient();
    const [c30, m30, mer, alertas] = await Promise.all([
      supabase.from("movimiento_inventario").select("id_movimiento", { count: "exact", head: true }).gte("fecha", hace30),
      supabase.from("movimiento_inventario").select("tipo, fecha, cantidad").gte("fecha", desde),
      supabase.from("merma").select("fecha, cantidad").gte("fecha", desde),
      supabase.from("alerta_stock").select("id_alerta", { count: "exact", head: true }).eq("estado", "activa"),
    ]);
    check(c30, "movimiento_inventario");
    movimientos30Dias = c30.count ?? 0;
    movs = check(m30, "movimiento_inventario") as FilaMov[];
    // Si la tabla merma da error, el gráfico sigue funcionando sin esa serie
    mermas = mer.error ? [] : ((mer.data ?? []) as FilaMerma[]);
    // Si la tabla alerta_stock aún no existe o da error, usamos los productos bajo mínimo
    alertasActivas = alertas.error ? bajoMinimo.length : alertas.count ?? 0;
  }

  return {
    stockTotal: productos.reduce((acc, p) => acc + p.stock_actual, 0),
    productosBajoMinimo: bajoMinimo.length,
    movimientos30Dias,
    alertasActivas,
    movimientosPorDia: agruparPorDia(movs, mermas),
    productosReposicion,
  };
}
