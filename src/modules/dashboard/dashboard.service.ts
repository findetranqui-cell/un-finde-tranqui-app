/**
 * UT-247: lecturas específicas del dashboard.
 *
 * Este módulo NO sustituye a `data.ts`: lo complementa para las consultas
 * nuevas que no existían antes (productos más vendidos en un periodo). Sigue
 * el mismo patrón: si Supabase no está configurado, devuelve vacío en lugar
 * de datos mock, porque este card es nuevo y no tiene equivalente en mock-data.
 *
 * Solo lectura. No modifica stock ni crea movimientos.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import type { ProductoMasVendido } from "@/modules/dashboard/dashboard.types";
import { dashboardQuerySchema, type DashboardQuery } from "@/modules/dashboard/dashboard.schema";

/** Valida los query params del endpoint del dashboard. */
export function validarDashboardQuery(params: URLSearchParams): Resultado<DashboardQuery> {
  const limiteRaw = params.get("limite");
  const parsed = dashboardQuerySchema.safeParse({
    desde: params.get("desde") ?? "",
    hasta: params.get("hasta") ?? "",
    limite: limiteRaw !== null && limiteRaw.trim() !== "" ? limiteRaw : undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Parámetros inválidos",
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

type ErrorBD = { message: string; code?: string };

function errorBD(e: ErrorBD): Resultado<never> {
  if (e.code === "P0001") return { ok: false, status: 400, error: e.message };
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación" };
  }
  if (e.code === "PGRST202" || e.code === "42P01") {
    return {
      ok: false,
      status: 500,
      error: "El servicio de productos más vendidos no está disponible",
    };
  }
  console.error("[dashboard] error de BD", JSON.stringify(e));
  return { ok: false, status: 500, error: "No se pudo completar la consulta. Intenta nuevamente." };
}

type FilaProducto = {
  id_producto: number;
  nombre: string;
  marca: string;
  capacidad: string;
  cantidad_vendida: number | string;
  stock_actual: number;
  stock_minimo: number;
  precio_venta: number | string;
};

/** Top N de productos por cantidad vendida en [desde, hasta]. */
export async function getProductosMasVendidos(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
  limite: number,
): Promise<Resultado<ProductoMasVendido[]>> {
  const { data, error } = await supabase.rpc("ventas_por_producto", {
    p_desde: desde,
    p_hasta: hasta,
    p_limite: limite,
  });
  if (error) return errorBD(error);

  const filas = (data ?? []) as FilaProducto[];
  return {
    ok: true,
    status: 200,
    data: filas.map((f) => ({
      id_producto: Number(f.id_producto),
      nombre: f.nombre,
      marca: f.marca,
      capacidad: f.capacidad,
      cantidad_vendida: Number(f.cantidad_vendida),
      stock_actual: Number(f.stock_actual),
      stock_minimo: Number(f.stock_minimo),
      precio_venta: Number(f.precio_venta),
    })),
  };
}
