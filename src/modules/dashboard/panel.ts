/**
 * Panel del dueño: ventas, ganancia, inventario y reposición.
 * Todo se calcula con las tablas existentes (venta, detalle_venta,
 * producto_proveedor, merma, producto); no requiere tablas nuevas.
 *
 * Criterio de ganancia: lo cobrado al cliente (precio con impuestos, menos
 * descuento) menos el costo de compra del producto (último precio registrado
 * con el proveedor). Es ganancia BRUTA: antes de impuestos y gastos.
 */
import "server-only";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import { getProductosActivos } from "@/modules/productos/productos.queries";
import type { ProductoConCategoria } from "@/modules/productos/productos.types";

const ZONA = "America/Lima";

export type FormaPago = "efectivo" | "tarjeta" | "yape_plin" | "transferencia";

export interface PuntoVentas {
  fecha: string; // YYYY-MM-DD (hora de Lima)
  dia: string; // dd/mm
  ventas: number;
  ganancia: number;
  pedidos: number;
}

export interface ProductoRanking {
  id_producto: number;
  nombre: string;
  capacidad: string;
  unidades: number;
  ingresos: number;
  ganancia: number;
  margen: number | null; // % sobre lo cobrado
}

export interface ProductoReponer {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_actual: number;
  stock_minimo: number;
  ventasDiarias: number;
  diasRestantes: number | null;
  sugerido: number;
  id_proveedor: number | null;
  proveedor: string | null;
  precio_compra: number | null;
}

export interface PanelDueno {
  mes: {
    nombre: string; // "octubre"
    ventas: number;
    ventasAnterior: number;
    ganancia: number;
    gananciaAnterior: number;
    margen: number | null;
    margenAnterior: number | null;
    pedidos: number;
    ticketPromedio: number;
    mermas: number;
    productosSinCosto: number;
  };
  inventario: {
    valorCosto: number;
    valorVenta: number;
    unidades: number;
  };
  serie: PuntoVentas[];
  porFormaPago: { forma: FormaPago; total: number; pedidos: number }[];
  topProductos: ProductoRanking[];
  reponer: ProductoReponer[];
}

// ---------------------------------------------------------------------------
// Fechas en hora de Lima
// ---------------------------------------------------------------------------

const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-10-19" en hora de Lima. */
function diaLima(fecha: Date | string): string {
  return fmtDia.format(typeof fecha === "string" ? new Date(fecha) : fecha);
}

/** Inicio de un día de Lima (00:00 -05:00) como ISO. Perú no tiene horario de verano. */
function inicioDiaLima(dia: string): string {
  return new Date(`${dia}T00:00:00-05:00`).toISOString();
}

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const redondear = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Consulta principal
// ---------------------------------------------------------------------------

type RelacionSimple<T> = T | T[] | null;
function unico<T>(r: RelacionSimple<T> | undefined): T | null {
  if (!r) return null;
  return Array.isArray(r) ? r[0] ?? null : r;
}

interface FilaVenta {
  fecha: string;
  total: number | string;
  forma_pago: FormaPago;
  detalle_venta: { id_producto: number; cantidad: number; precio_unitario: number | string; descuento_pct: number | string }[];
}

interface FilaCosto {
  id_producto: number;
  precio_compra: number | string;
  fecha_actualizacion: string;
  proveedor: RelacionSimple<{ id_proveedor: number; nombre: string }>;
}

export async function getPanelDueno(diasGrafico: number): Promise<PanelDueno> {
  const productos = await getProductosActivos();

  const hoy = diaLima(new Date());
  const [anio, mesNum, diaNum] = hoy.split("-").map(Number);
  const inicioMes = `${hoy.slice(0, 7)}-01`;
  const mesAnteriorDate = new Date(Date.UTC(anio, mesNum - 2, 1));
  const inicioMesAnterior = mesAnteriorDate.toISOString().slice(0, 10);
  const diasMesAnterior = new Date(Date.UTC(anio, mesNum - 1, 0)).getUTCDate();
  // Mes anterior "al mismo día": 1 al 19 de septiembre si hoy es 19 de octubre
  const finComparable = sumarDias(inicioMesAnterior, Math.min(diaNum, diasMesAnterior));
  const inicioGrafico = sumarDias(hoy, -(diasGrafico - 1));
  const inicio30 = sumarDias(hoy, -29);
  const desde = [inicioMesAnterior, inicioGrafico, inicio30].sort()[0];

  let ventas: FilaVenta[] = [];
  let costos: FilaCosto[] = [];
  let mermas: { fecha: string; cantidad: number; costo_unitario: number | string }[] = [];

  if (supabaseConfigurado) {
    const supabase = await createClient();
    const [rv, rc, rm] = await Promise.all([
      supabase
        .from("venta")
        .select("fecha, total, forma_pago, detalle_venta(id_producto, cantidad, precio_unitario, descuento_pct)")
        .eq("estado", "activo")
        .gte("fecha", inicioDiaLima(desde)),
      supabase
        .from("producto_proveedor")
        .select("id_producto, precio_compra, fecha_actualizacion, proveedor(id_proveedor, nombre)"),
      supabase.from("merma").select("fecha, cantidad, costo_unitario").gte("fecha", inicioDiaLima(inicioMes)),
    ]);
    if (rv.error) throw new Error(`Supabase (venta): ${rv.error.message}`);
    ventas = (rv.data ?? []) as unknown as FilaVenta[];
    costos = rc.error ? [] : ((rc.data ?? []) as unknown as FilaCosto[]);
    mermas = rm.error ? [] : (rm.data ?? []);
  }

  // Costo por producto = último precio de compra registrado; proveedor sugerido = el más barato
  const costo = new Map<number, number>();
  const masBarato = new Map<number, { id_proveedor: number; proveedor: string; precio: number }>();
  const ultimaFecha = new Map<number, string>();
  for (const c of costos) {
    const precio = Number(c.precio_compra);
    if (!ultimaFecha.has(c.id_producto) || c.fecha_actualizacion > ultimaFecha.get(c.id_producto)!) {
      ultimaFecha.set(c.id_producto, c.fecha_actualizacion);
      costo.set(c.id_producto, precio);
    }
    const actual = masBarato.get(c.id_producto);
    if (!actual || precio < actual.precio) {
      const proveedor = unico(c.proveedor);
      if (proveedor) {
        masBarato.set(c.id_producto, {
          id_proveedor: proveedor.id_proveedor,
          proveedor: proveedor.nombre,
          precio,
        });
      }
    }
  }

  const porId = new Map<number, ProductoConCategoria>(productos.map((p) => [p.id_producto, p]));

  // Serie diaria del gráfico
  const serie = new Map<string, PuntoVentas>();
  for (let i = 0; i < diasGrafico; i++) {
    const f = sumarDias(inicioGrafico, i);
    serie.set(f, { fecha: f, dia: `${f.slice(8, 10)}/${f.slice(5, 7)}`, ventas: 0, ganancia: 0, pedidos: 0 });
  }

  const mes = { ventas: 0, ganancia: 0, cobradoConCosto: 0, pedidos: 0 };
  const ant = { ventas: 0, ganancia: 0, cobradoConCosto: 0 };
  const formas = new Map<FormaPago, { total: number; pedidos: number }>();
  const ranking = new Map<number, { unidades: number; ingresos: number; ganancia: number; cobradoConCosto: number }>();
  const unidades30 = new Map<number, number>();
  const sinCosto = new Set<number>();

  for (const v of ventas) {
    const dia = diaLima(v.fecha);
    const total = Number(v.total);
    let gananciaVenta = 0;
    let cobradoConCosto = 0;

    for (const d of v.detalle_venta ?? []) {
      const cobrado = Number(d.precio_unitario) * d.cantidad * (1 - Number(d.descuento_pct) / 100);
      const c = costo.get(d.id_producto);
      const g = c === undefined ? 0 : cobrado - c * d.cantidad;
      if (c !== undefined) {
        gananciaVenta += g;
        cobradoConCosto += cobrado;
      }

      if (dia >= inicio30) unidades30.set(d.id_producto, (unidades30.get(d.id_producto) ?? 0) + d.cantidad);
      if (dia >= inicioMes) {
        if (c === undefined) sinCosto.add(d.id_producto);
        const r = ranking.get(d.id_producto) ?? { unidades: 0, ingresos: 0, ganancia: 0, cobradoConCosto: 0 };
        r.unidades += d.cantidad;
        r.ingresos += cobrado;
        if (c !== undefined) {
          r.ganancia += g;
          r.cobradoConCosto += cobrado;
        }
        ranking.set(d.id_producto, r);
      }
    }

    const punto = serie.get(dia);
    if (punto) {
      punto.ventas += total;
      punto.ganancia += gananciaVenta;
      punto.pedidos += 1;
    }

    if (dia >= inicioMes) {
      mes.ventas += total;
      mes.ganancia += gananciaVenta;
      mes.cobradoConCosto += cobradoConCosto;
      mes.pedidos += 1;
      const f = formas.get(v.forma_pago) ?? { total: 0, pedidos: 0 };
      f.total += total;
      f.pedidos += 1;
      formas.set(v.forma_pago, f);
    } else if (dia >= inicioMesAnterior && dia < finComparable) {
      ant.ventas += total;
      ant.ganancia += gananciaVenta;
      ant.cobradoConCosto += cobradoConCosto;
    }
  }

  const margen = (g: number, base: number) => (base > 0 ? redondear((g / base) * 100) : null);

  // Reposición: bajo mínimo o que se acaba en menos de una semana
  const reponer: ProductoReponer[] = productos
    .map((p) => {
      const ventasDiarias = (unidades30.get(p.id_producto) ?? 0) / 30;
      const diasRestantes = ventasDiarias > 0 ? Math.floor(p.stock_actual / ventasDiarias) : null;
      // Pedir para cubrir 14 días de venta y quedar sobre el mínimo
      const objetivo = Math.ceil(ventasDiarias * 14) + p.stock_minimo;
      const sugerido = Math.max(objetivo - p.stock_actual, p.stock_actual <= p.stock_minimo ? p.stock_minimo - p.stock_actual + 1 : 0);
      const prov = masBarato.get(p.id_producto);
      return {
        id_producto: p.id_producto,
        nombre: p.nombre,
        capacidad: p.capacidad,
        stock_actual: p.stock_actual,
        stock_minimo: p.stock_minimo,
        ventasDiarias: redondear(ventasDiarias),
        diasRestantes,
        sugerido,
        id_proveedor: prov?.id_proveedor ?? null,
        proveedor: prov?.proveedor ?? null,
        precio_compra: prov?.precio ?? null,
      };
    })
    .filter((p) => p.stock_actual <= p.stock_minimo || (p.diasRestantes !== null && p.diasRestantes < 7))
    .sort((a, b) => (a.diasRestantes ?? (a.stock_actual <= a.stock_minimo ? -1 : 999)) - (b.diasRestantes ?? (b.stock_actual <= b.stock_minimo ? -1 : 999)));

  const topProductos: ProductoRanking[] = [...ranking.entries()]
    .map(([id, r]) => {
      const p = porId.get(id);
      return {
        id_producto: id,
        nombre: p?.nombre ?? `Producto #${id}`,
        capacidad: p?.capacidad ?? "",
        unidades: r.unidades,
        ingresos: redondear(r.ingresos),
        ganancia: redondear(r.ganancia),
        margen: margen(r.ganancia, r.cobradoConCosto),
      };
    })
    .sort((a, b) => b.ganancia - a.ganancia || b.ingresos - a.ingresos)
    .slice(0, 5);

  const ordenFormas: FormaPago[] = ["efectivo", "yape_plin", "tarjeta", "transferencia"];

  return {
    mes: {
      nombre: new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mesNum - 1, 1))),
      ventas: redondear(mes.ventas),
      ventasAnterior: redondear(ant.ventas),
      ganancia: redondear(mes.ganancia),
      gananciaAnterior: redondear(ant.ganancia),
      margen: margen(mes.ganancia, mes.cobradoConCosto),
      margenAnterior: margen(ant.ganancia, ant.cobradoConCosto),
      pedidos: mes.pedidos,
      ticketPromedio: mes.pedidos ? redondear(mes.ventas / mes.pedidos) : 0,
      mermas: redondear(mermas.reduce((acc, m) => acc + m.cantidad * Number(m.costo_unitario), 0)),
      productosSinCosto: sinCosto.size,
    },
    inventario: {
      valorCosto: redondear(productos.reduce((acc, p) => acc + p.stock_actual * (costo.get(p.id_producto) ?? 0), 0)),
      valorVenta: redondear(productos.reduce((acc, p) => acc + p.stock_actual * p.precio_venta, 0)),
      unidades: productos.reduce((acc, p) => acc + p.stock_actual, 0),
    },
    serie: [...serie.values()].map((p) => ({ ...p, ventas: redondear(p.ventas), ganancia: redondear(p.ganancia) })),
    porFormaPago: ordenFormas.map((forma) => ({ forma, total: redondear(formas.get(forma)?.total ?? 0), pedidos: formas.get(forma)?.pedidos ?? 0 })),
    topProductos,
    reponer,
  };
}
