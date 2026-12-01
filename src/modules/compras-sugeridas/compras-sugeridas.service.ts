/**
 * UT-247: reglas de backend para las sugerencias de compra.
 *
 * Dos consultas de SOLO LECTURA contra las RPC creadas en la migración
 * 20261023000000_sugerencias_compra.sql:
 *
 *   1) getProveedoresConSugerencias → proveedores activos que surten al menos
 *      un producto bajo mínimo con ventas en el periodo. Puebla el selector
 *      del generador, ordenado por número de productos sugeridos (desc) para
 *      que el frontend pueda preseleccionar el más relevante.
 *
 *   2) getSugerencias → productos de UN proveedor con stock ≤ mínimo y ventas
 *      en el periodo, ordenados por cantidad vendida desc. Devuelve la
 *      cantidad_sugerida ya calculada y el precio de compra de referencia.
 *
 * La compra real NO pasa por este módulo: se hace con el endpoint existente
 * POST /api/entradas (RPC registrar_entrada). Este archivo no modifica stock
 * ni genera movimientos.
 *
 * Los errores de las RPC llegan con mensajes de dominio (RAISE EXCEPTION en
 * español) y se devuelven tal cual al cliente. Los códigos técnicos se
 * degradan a un mensaje genérico.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import type { ProveedorConSugerencias, SugerenciaCompra } from "@/modules/compras-sugeridas/compras-sugeridas.types";
import { periodoQuerySchema, type PeriodoQuery } from "@/modules/compras-sugeridas/compras-sugeridas.schema";

/** Valida los query params del endpoint (desde, hasta, id_proveedor). */
export function validarPeriodo(params: URLSearchParams): Resultado<PeriodoQuery> {
  const idProveedorRaw = params.get("id_proveedor");
  const idProveedor =
    idProveedorRaw !== null && idProveedorRaw.trim() !== "" ? idProveedorRaw : undefined;

  const parsed = periodoQuerySchema.safeParse({
    desde: params.get("desde") ?? "",
    hasta: params.get("hasta") ?? "",
    id_proveedor: idProveedor,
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

/**
 * Traduce errores de PostgREST/PostgreSQL a respuestas HTTP.
 *
 *   * P0001 → las RPC usan RAISE EXCEPTION con mensajes legibles ("El periodo
 *     es obligatorio", "Solo un administrador activo..."), así que se
 *     devuelven tal cual con 400.
 *   * 42501 / RLS → 403.
 *   * Función inexistente (PGRST202 / 42P01) → 500 con mensaje genérico;
 *     suele significar que la migración no se aplicó todavía.
 *   * Cualquier otro código se degrada a 500 genérico para no filtrar
 *     detalles técnicos al cliente.
 */
function errorBD(e: ErrorBD): Resultado<never> {
  if (e.code === "P0001") {
    return { ok: false, status: 400, error: e.message };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación" };
  }
  if (e.code === "PGRST202" || e.code === "42P01") {
    return { ok: false, status: 500, error: "El servicio de sugerencias no está disponible" };
  }
  console.error("[compras-sugeridas] error de BD", JSON.stringify(e));
  return { ok: false, status: 500, error: "No se pudo completar la consulta. Intenta nuevamente." };
}

// PostgREST puede devolver los bigint y numeric como string. Normalizamos
// a number en el borde del módulo para que el resto de la app trabaje con
// tipos homogéneos y sin sorpresas al ordenar o sumar.
type FilaProveedor = {
  id_proveedor: number;
  nombre: string;
  productos_count: number | string;
};

type FilaSugerencia = {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_actual: number;
  stock_minimo: number;
  cantidad_vendida: number | string;
  cantidad_sugerida: number | string;
  precio_compra: number | string;
};

/** Proveedores con al menos un producto bajo mínimo y ventas en el periodo. */
export async function getProveedoresConSugerencias(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
): Promise<Resultado<ProveedorConSugerencias[]>> {
  const { data, error } = await supabase.rpc("proveedores_con_sugerencias", {
    p_desde: desde,
    p_hasta: hasta,
  });
  if (error) return errorBD(error);

  const filas = (data ?? []) as FilaProveedor[];
  return {
    ok: true,
    status: 200,
    data: filas.map((f) => ({
      id_proveedor: Number(f.id_proveedor),
      nombre: f.nombre,
      productos_count: Number(f.productos_count),
    })),
  };
}

/** Productos sugeridos de un proveedor concreto en el periodo. */
export async function getSugerencias(
  supabase: SupabaseClient,
  desde: string,
  hasta: string,
  idProveedor: number,
): Promise<Resultado<SugerenciaCompra[]>> {
  const { data, error } = await supabase.rpc("sugerencias_compra", {
    p_desde: desde,
    p_hasta: hasta,
    p_id_proveedor: idProveedor,
  });
  if (error) return errorBD(error);

  const filas = (data ?? []) as FilaSugerencia[];
  return {
    ok: true,
    status: 200,
    data: filas.map((f) => ({
      id_producto: Number(f.id_producto),
      nombre: f.nombre,
      capacidad: f.capacidad,
      stock_actual: Number(f.stock_actual),
      stock_minimo: Number(f.stock_minimo),
      cantidad_vendida: Number(f.cantidad_vendida),
      cantidad_sugerida: Number(f.cantidad_sugerida),
      precio_compra: Number(f.precio_compra),
    })),
  };
}
