/**
 * UT-54: lógica de backend para productos, usada por los endpoints
 * /api/productos y /api/productos/[id].
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  estadoProductoSchema,
  productoSchema,
  type EstadoProductoInput,
  type ProductoInput,
} from "./validations";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";

export type Resultado<T = undefined> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: string; status: number; detalles?: unknown };

/**
 * Devuelve el cliente de Supabase para el backend, solo si hay sesión.
 * - Con SUPABASE_SERVICE_ROLE_KEY → cliente admin (según el README del equipo).
 * - Sin ella → cliente con la sesión del usuario (respeta RLS).
 */
export async function clienteBackend(): Promise<Resultado<SupabaseClient>> {
  if (!supabaseConfigurado) {
    return { ok: false, status: 503, error: "Supabase no está configurado (.env.local)" };
  }
  const sesion = await createClient();
  const { data } = await sesion.auth.getClaims();
  if (!data?.claims) return { ok: false, status: 401, error: "Debes iniciar sesión" };
  return { ok: true, status: 200, data: createAdminClient() ?? sesion };
}

/** Valida el cuerpo de la petición con el mismo schema del formulario. */
export function validarProducto(body: unknown): Resultado<ProductoInput> {
  const parsed = productoSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos",
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

/** Valida la petición específica de cambio de estado de UT-71. */
export function validarEstadoProducto(body: unknown): Resultado<EstadoProductoInput> {
  const parsed = estadoProductoSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Estado inválido",
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

function errorBD(e: { message: string; code?: string }): Resultado<never> {
  if (e.code === "23505") return { ok: false, status: 409, error: "Ya existe un registro con esos datos" };
  if (e.code === "23503") return { ok: false, status: 400, error: "La categoría o el proveedor no existe" };
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación (RLS)" };
  }
  return { ok: false, status: 500, error: e.message };
}

async function guardarProveedores(
  supabase: SupabaseClient,
  idProducto: number,
  proveedores: ProductoInput["proveedores"],
): Promise<Resultado<null>> {
  const del = await supabase.from("producto_proveedor").delete().eq("id_producto", idProducto);
  // Si la tabla producto_proveedor aún no existe, se omite sin romper el registro
  if (del.error?.code === "PGRST205" || del.error?.code === "42P01") {
    return { ok: true, status: 200, data: null };
  }
  if (del.error) return errorBD(del.error);
  if (proveedores.length === 0) return { ok: true, status: 200, data: null };

  const hoy = new Date().toISOString().slice(0, 10);
  const { error } = await supabase
    .from("producto_proveedor")
    .insert(proveedores.map((p) => ({ ...p, id_producto: idProducto, fecha_actualizacion: hoy })));
  if (error) return errorBD(error);
  return { ok: true, status: 200, data: null };
}

export async function crearProducto(
  supabase: SupabaseClient,
  input: ProductoInput,
): Promise<Resultado<{ id_producto: number }>> {
  const { proveedores, ...producto } = input;
  const { data, error } = await supabase.from("producto").insert(producto).select("id_producto").single();
  if (error) return errorBD(error);

  const id = data.id_producto as number;
  const prov = await guardarProveedores(supabase, id, proveedores);
  if (!prov.ok) return prov;
  return { ok: true, status: 201, data: { id_producto: id } };
}

export async function actualizarProducto(
  supabase: SupabaseClient,
  id: number,
  input: ProductoInput,
): Promise<Resultado<{ id_producto: number }>> {
  // El stock no se cambia al editar: se cambia con movimientos o ajustes
  const { proveedores, stock_actual: _stock, ...cambios } = input;
  void _stock;
  const { data, error } = await supabase
    .from("producto")
    .update({ ...cambios, updated_at: new Date().toISOString() })
    .eq("id_producto", id)
    .select("id_producto");
  if (error) return errorBD(error);
  if (!data || data.length === 0) return { ok: false, status: 404, error: "El producto no existe" };

  const prov = await guardarProveedores(supabase, id, proveedores);
  if (!prov.ok) return prov;
  return { ok: true, status: 200, data: { id_producto: id } };
}

/** UT-71: modifica únicamente el estado del producto. */
export async function actualizarEstadoProducto(
  supabase: SupabaseClient,
  id: number,
  estado: EstadoProductoInput["estado"],
): Promise<Resultado<{ id_producto: number; estado: EstadoProductoInput["estado"] }>> {
  const { data, error } = await supabase
    .from("producto")
    .update({ estado, updated_at: new Date().toISOString() })
    .eq("id_producto", id)
    .select("id_producto, estado");

  if (error) return errorBD(error);
  if (!data || data.length === 0) return { ok: false, status: 404, error: "El producto no existe" };
  return { ok: true, status: 200, data: data[0] as { id_producto: number; estado: EstadoProductoInput["estado"] } };
}
