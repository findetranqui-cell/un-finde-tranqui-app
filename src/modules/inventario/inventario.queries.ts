/**
 * Consultas de lectura — inventario. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { MovimientoInventario } from "@/modules/inventario/inventario.types";
// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export async function getMovimientos(limite = 25): Promise<{ total: number; filas: MovimientoInventario[] }> {
  if (!supabaseConfigurado) {
    const filas = [...mock.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { total: filas.length, filas: filas.slice(0, limite) };
  }
  const supabase = await createClient();
  const res = await supabase
    .from("movimiento_inventario")
    .select("id_movimiento, id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_entrada, id_venta, costo_unitario, id_documento_ajuste, id_documento_merma", {
      count: "exact",
    })
    .order("fecha", { ascending: false })
    .limit(limite);
  if (res.error) {
    const fallback = await supabase
      .from("movimiento_inventario")
      .select("id_movimiento, id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones", { count: "exact" })
      .order("fecha", { ascending: false })
      .limit(limite);
    return { total: fallback.count ?? 0, filas: check<MovimientoInventario[]>(fallback, "movimiento_inventario") };
  }
  return { total: res.count ?? 0, filas: check<MovimientoInventario[]>(res, "movimiento_inventario") };
}
