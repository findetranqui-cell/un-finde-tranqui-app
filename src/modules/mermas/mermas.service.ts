/**
 * Mermas: historial (UT-33) y datos para el registro con grilla de productos.
 * El registro va por la Server Action registrarMerma → RPC registrar_documento_merma.
 */
import "server-only";
import { getProductosActivos } from "@/modules/productos/productos.queries";
import { promediarPreciosCompra, type ResumenCosto } from "@/modules/inventario/costos";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";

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
  /** Promedio de los precios de compra de todos los proveedores; si no hay, precio de venta. */
  costo_unitario: number;
  costo_origen: "promedio" | "precio_venta";
  /** Proveedores que aportaron al promedio (0 cuando se usó el precio de venta). */
  proveedores_count: number;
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
};

/**
 * Productos activos con su stock teórico y costo unitario.
 *
 * Usa la misma regla que `public.costo_promedio_producto()`: promedio de los
 * precios de compra de TODOS los proveedores del producto. Si el producto no
 * tiene proveedores asociados, se valoriza con su precio de venta (la BD no
 * admite precio de compra 0, y la merma exige un costo mayor a 0).
 *
 * Tolera la ausencia de la tabla (PGRST205/42P01) cayendo al precio de venta,
 * igual que `getCostosPromedio()` en `ajustes.ts`.
 */
export async function getProductosMerma(): Promise<ProductoMerma[]> {
  const productos = await getProductosActivos();
  let costos = new Map<number, ResumenCosto>();

  if (supabaseConfigurado && productos.length > 0) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("producto_proveedor")
      .select("id_producto, precio_compra")
      .in(
        "id_producto",
        productos.map((p) => p.id_producto),
      );

    if (error && error.code !== "PGRST205" && error.code !== "42P01") {
      throw new Error(error.message);
    }
    if (!error) costos = promediarPreciosCompra((data ?? []) as FilaCosto[]);
  }

  return productos.map((p) => {
    const resumen = costos.get(p.id_producto);
    return {
      id_producto: p.id_producto,
      nombre: p.nombre,
      marca: p.marca ?? "",
      capacidad: p.capacidad,
      stock_actual: p.stock_actual,
      costo_unitario: resumen?.costo ?? Number(p.precio_venta),
      costo_origen: resumen ? "promedio" : "precio_venta",
      proveedores_count: resumen?.proveedores ?? 0,
    };
  });
}