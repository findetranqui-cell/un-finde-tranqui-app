/**
 * Mermas: historial (UT-33) y datos para el registro con grilla de productos.
 * El registro va por la Server Action registrarMerma → RPC registrar_documento_merma.
 */
import "server-only";
import { getProductosActivos } from "./data";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";

export type MermaHistorial = {
  id_merma: number;
  id_documento_merma: number | null;
  fecha: string; // ISO en UTC
  producto: string;
  marca: string;
  cantidad: number;
  motivo: string;
  costo_unitario: number;
  costo_total: number;
  responsable: string;
  observaciones: string | null;
};

/** Producto que se puede agregar a la grilla de merma. */
export type ProductoMerma = {
  id_producto: number;
  nombre: string;
  marca: string;
  capacidad: string;
  /** Stock teórico: disponibilidad registrada en el sistema. */
  stock_actual: number;
  /** Costo unitario vigente (último precio de compra; si no hay, precio de venta). */
  costo_unitario: number;
  costo_origen: "compra" | "precio_venta";
};

type Fila = {
  id_merma: number;
  id_documento_merma?: number | null;
  fecha: string;
  cantidad: number;
  motivo: string;
  costo_unitario: number | string;
  observaciones: string | null;
  producto: { nombre: string; marca: string } | null;
  usuario: { nombre: string } | null;
};

const COLUMNAS_BASE =
  "id_merma, fecha, cantidad, motivo, costo_unitario, observaciones, producto(nombre, marca), usuario(nombre)";

/**
 * La columna fecha es "timestamp" (sin zona) y la RPC guarda en UTC,
 * así que se le agrega la Z para que el navegador la convierta bien a hora de Lima.
 */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

export async function getMermas(): Promise<MermaHistorial[]> {
  if (!supabaseConfigurado) return [];
  const supabase = await createClient();
  const consultar = (columnas: string) =>
    supabase
      .from("merma")
      .select(columnas)
      .order("fecha", { ascending: false })
      .order("id_merma", { ascending: false });

  let res = await consultar(`${COLUMNAS_BASE}, id_documento_merma`);
  // Si aún no se aplicó la migración del documento de merma, se lee sin esa columna.
  if (res.error?.code === "42703") res = await consultar(COLUMNAS_BASE);
  if (res.error) throw new Error(res.error.message);

  return ((res.data ?? []) as unknown as Fila[]).map((f) => {
    const costo = Number(f.costo_unitario);
    return {
      id_merma: f.id_merma,
      id_documento_merma: f.id_documento_merma ?? null,
      fecha: aIsoUtc(f.fecha),
      producto: f.producto?.nombre ?? "—",
      marca: f.producto?.marca ?? "",
      cantidad: f.cantidad,
      motivo: f.motivo,
      costo_unitario: costo,
      costo_total: costo * f.cantidad,
      responsable: f.usuario?.nombre ?? "—",
      observaciones: f.observaciones,
    };
  });
}

/**
 * Número que tendrá el próximo documento de merma (referencial: el definitivo
 * lo asigna la base de datos al confirmar). null si aún no existe la tabla.
 */
export async function getSiguienteIdMerma(): Promise<number | null> {
  if (!supabaseConfigurado) return 1;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("merma_documento")
    .select("id_documento_merma")
    .order("id_documento_merma", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data?.id_documento_merma ?? 0) + 1;
}

type FilaCosto = {
  id_producto: number;
  precio_compra: number | string;
  fecha_actualizacion: string;
  updated_at: string;
};

/**
 * Productos activos con su stock teórico y costo unitario vigente.
 * Usa la misma regla que public.costo_vigente_producto() en la base de datos:
 * el precio de compra más reciente y, si el producto no tiene compras, su precio de venta.
 */
export async function getProductosMerma(): Promise<ProductoMerma[]> {
  const productos = await getProductosActivos();
  const costos = new Map<number, number>();

  if (supabaseConfigurado && productos.length > 0) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("producto_proveedor")
      .select("id_producto, precio_compra, fecha_actualizacion, updated_at")
      .in("id_producto", productos.map((p) => p.id_producto))
      .order("fecha_actualizacion", { ascending: false })
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    for (const fila of (data ?? []) as FilaCosto[]) {
      if (!costos.has(fila.id_producto)) costos.set(fila.id_producto, Number(fila.precio_compra));
    }
  }

  return productos.map((p) => {
    const compra = costos.get(p.id_producto);
    return {
      id_producto: p.id_producto,
      nombre: p.nombre,
      marca: p.marca ?? "",
      capacidad: p.capacidad,
      stock_actual: p.stock_actual,
      costo_unitario: compra ?? Number(p.precio_venta),
      costo_origen: compra !== undefined ? "compra" : "precio_venta",
    };
  });
}
