/**
 * Consultas de lectura — entradas. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check } from "@/db/consultas";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { DetalleEntrada, Entrada } from "@/modules/entradas/entradas.types";
// ---------------------------------------------------------------------------
// Compras / entradas de inventario
// ---------------------------------------------------------------------------

function normalizarEntrada(fila: Record<string, unknown>): Entrada {
  const proveedor = fila.proveedor as { nombre: string } | null | undefined;
  const detalles = (fila.detalle_entrada as Record<string, unknown>[] | undefined) ?? [];
  return {
    ...(fila as unknown as Entrada),
    subtotal: Number(fila.subtotal),
    igv: Number(fila.igv),
    total: Number(fila.total),
    proveedor: proveedor ?? null,
    detalle_entrada: detalles.map((d) => ({
      ...(d as unknown as DetalleEntrada),
      cantidad: Number(d.cantidad),
      precio_compra: Number(d.precio_compra),
      subtotal: Number(d.subtotal),
    })) as DetalleEntrada[],
  };
}

export async function getEntradas(limite = 25): Promise<{ total: number; filas: Entrada[] }> {
  if (!supabaseConfigurado) return { total: 0, filas: [] };
  const supabase = await createClient();
  const res = await supabase
    .from("entrada")
    .select(
      "id_entrada, id_proveedor, id_usuario, tipo_documento, serie, numero, fecha_documento, subtotal, igv, total, estado, observacion, motivo_anulacion, created_at, proveedor(nombre)",
      { count: "exact" },
    )
    .order("fecha_documento", { ascending: false })
    .order("id_entrada", { ascending: false })
    .limit(limite);
  return { total: res.count ?? 0, filas: check(res, "entrada").map((f) => normalizarEntrada(f as Record<string, unknown>)) };
}

export async function getEntrada(id: number): Promise<Entrada | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const res = await supabase
    .from("entrada")
    .select(
      "id_entrada, id_proveedor, id_usuario, tipo_documento, serie, numero, fecha_documento, subtotal, igv, total, estado, observacion, motivo_anulacion, created_at, proveedor(nombre), detalle_entrada(id_detalle, id_entrada, id_producto, cantidad, precio_compra, subtotal, producto_nombre, producto_marca, producto_capacidad, producto(nombre, marca))",
    )
    .eq("id_entrada", id)
    .maybeSingle();
  if (res.error) check(res, "entrada");
  return res.data ? normalizarEntrada(res.data as Record<string, unknown>) : null;
}
