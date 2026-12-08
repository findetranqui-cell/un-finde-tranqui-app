/**
 * Consultas de lectura — dashboard.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 *
 * Ajuste de roles (20261208*):
 *   - getMovimientosPorDia() se extrae de getResumenDashboard para que la
 *     variante del dashboard del ALMACENERO cargue solo el gráfico de
 *     movimientos, sin reposición ni consultas del panel del dueño.
 *   - getSerieVentasGanancia() alimenta la variante del VENDEDOR vía la RPC
 *     SECURITY DEFINER dashboard_ventas_ganancia (20261208000003). El vendedor
 *     no puede leer producto_proveedor por RLS: la ganancia se calcula en la
 *     BD y aquí solo se rellenan con ceros los días sin ventas (igual que
 *     panel.ts). Tolera PGRST202 (migración pendiente) devolviendo un aviso.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { check, type RelacionSimple, unico } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import { getProductosActivos } from "@/modules/productos/productos.queries";
import type { ProductoConCategoria } from "@/modules/productos/productos.types";
import type { PuntoVentas } from "@/modules/dashboard/panel";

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

function agruparPorDia(movs: FilaMov[], mermas: FilaMerma[], dias = DIAS_GRAFICO): MovimientoDia[] {
  const mapa = new Map<string, MovimientoDia>();
  for (let i = dias - 1; i >= 0; i--) {
    const fecha = diaLima(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
    const [, mes, dia] = fecha.split("-");
    mapa.set(fecha, { fecha, dia: `${dia}/${mes}`, entradas: 0, salidas: 0, mermas: 0 });
  }
  for (const m of movs) {
    const d = mapa.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (!d) continue;
    if (m.tipo === "entrada") d.entradas += Number(m.cantidad) || 0;
    else d.salidas += Number(m.cantidad) || 0;
  }
  for (const m of mermas) {
    const d = mapa.get(diaLima(new Date(aIsoUtc(m.fecha))));
    if (d) d.mermas += Number(m.cantidad) || 0;
  }
  return [...mapa.values()];
}

/**
 * Serie diaria de movimientos (unidades) para el gráfico. Extraída de
 * getResumenDashboard para que la variante del almacenero no cargue
 * reposición ni KPIs. Acepta un cliente ya creado para no duplicar la
 * lectura de cookies cuando se llama desde getResumenDashboard.
 */
export async function getMovimientosPorDia(
  dias = DIAS_GRAFICO,
  cliente?: SupabaseClient,
): Promise<MovimientoDia[]> {
  if (!supabaseConfigurado) return agruparPorDia(mock.movimientos, [], dias);

  const supabase = cliente ?? (await createClient());
  // Un día de margen para no perder el borde por la zona horaria.
  const desde = new Date(Date.now() - (dias + 1) * 24 * 60 * 60 * 1000).toISOString();
  const [m, mer] = await Promise.all([
    supabase.from("movimiento_inventario").select("tipo, fecha, cantidad").gte("fecha", desde),
    supabase.from("merma").select("fecha, cantidad").gte("fecha", desde),
  ]);
  const movs = check(m, "movimiento_inventario") as FilaMov[];
  // Si la tabla merma da error, el gráfico sigue funcionando sin esa serie.
  const mermas = mer.error ? [] : ((mer.data ?? []) as FilaMerma[]);
  return agruparPorDia(movs, mermas, dias);
}

// ---------------------------------------------------------------------------
// Variante del vendedor: ventas y ganancia (RPC dashboard_ventas_ganancia)
// ---------------------------------------------------------------------------

export interface SerieVentasGanancia {
  serie: PuntoVentas[];
  /** Aviso para la UI (migración pendiente, permiso, error). null = todo OK. */
  aviso: string | null;
}

type FilaVentasGanancia = {
  fecha: string; // YYYY-MM-DD (la RPC agrupa en America/Lima)
  ventas: number | string;
  ganancia: number | string;
  pedidos: number | string;
};

/**
 * Serie diaria de ventas/ganancia/pedidos para el dashboard del vendedor.
 * La ganancia la calcula la BD (SECURITY DEFINER): el vendedor no puede leer
 * producto_proveedor por RLS. Aquí solo se rellenan los días sin ventas con
 * ceros, igual que panel.ts. Usa el cliente de sesión porque la RPC lee
 * auth.uid() (puede_vender()).
 */
export async function getSerieVentasGanancia(dias = 14): Promise<SerieVentasGanancia> {
  const n = Math.max(1, Math.min(90, Math.trunc(dias)));
  const puntos: PuntoVentas[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const fecha = diaLima(new Date(Date.now() - i * 24 * 60 * 60 * 1000));
    const [, mes, dia] = fecha.split("-");
    puntos.push({ fecha, dia: `${dia}/${mes}`, ventas: 0, ganancia: 0, pedidos: 0 });
  }
  if (!supabaseConfigurado) return { serie: puntos, aviso: null }; // modo prueba

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_ventas_ganancia", {
    p_desde: puntos[0].fecha,
    p_hasta: puntos[puntos.length - 1].fecha,
  });

  if (error) {
    if (
      error.code === "PGRST202" ||
      error.code === "42P01" ||
      error.message.includes("Could not find the function")
    ) {
      return {
        serie: puntos,
        aviso:
          "El dashboard de ventas requiere la migración 20261208000003 (dashboard_ventas_ganancia). Aplícala con supabase db push.",
      };
    }
    if (error.code === "P0001") {
      return { serie: puntos, aviso: error.message };
    }
    console.error("[dashboard:getSerieVentasGanancia]", error.message);
    return { serie: puntos, aviso: "No se pudo cargar la serie de ventas y ganancia." };
  }

  const porDia = new Map<string, FilaVentasGanancia>();
  for (const fila of (data ?? []) as FilaVentasGanancia[]) porDia.set(fila.fecha, fila);
  for (const punto of puntos) {
    const fila = porDia.get(punto.fecha);
    if (!fila) continue;
    punto.ventas = Number(fila.ventas) || 0;
    punto.ganancia = Number(fila.ganancia) || 0;
    punto.pedidos = Number(fila.pedidos) || 0;
  }
  return { serie: puntos, aviso: null };
}

// ---------------------------------------------------------------------------
// Resumen del panel del dueño (solo administradores)
// ---------------------------------------------------------------------------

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

  const hace30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  let movimientos30Dias: number;
  let alertasActivas: number;
  let movimientosPorDia: MovimientoDia[];

  if (!supabaseConfigurado) {
    movimientos30Dias = mock.movimientos.filter((m) => m.fecha >= hace30).length;
    alertasActivas = bajoMinimo.length;
    movimientosPorDia = await getMovimientosPorDia();
  } else {
    const supabase = await createClient();
    const [c30, alertas, porDia] = await Promise.all([
      supabase.from("movimiento_inventario").select("id_movimiento", { count: "exact", head: true }).gte("fecha", hace30),
      supabase.from("alerta_stock").select("id_alerta", { count: "exact", head: true }).eq("estado", "activa"),
      getMovimientosPorDia(DIAS_GRAFICO, supabase),
    ]);
    check(c30, "movimiento_inventario");
    movimientos30Dias = c30.count ?? 0;
    // Si la tabla alerta_stock aún no existe o da error, usamos los productos bajo mínimo.
    alertasActivas = alertas.error ? bajoMinimo.length : alertas.count ?? 0;
    movimientosPorDia = porDia;
  }

  return {
    stockTotal: productos.reduce((acc, p) => acc + p.stock_actual, 0),
    productosBajoMinimo: bajoMinimo.length,
    movimientos30Dias,
    alertasActivas,
    movimientosPorDia,
    productosReposicion,
  };
}