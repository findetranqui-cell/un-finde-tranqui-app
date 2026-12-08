/**
 * El tipo Resultado<T> y el helper clienteBackend() viven ahora en módulos
 * compartidos (src/shared/utils/resultado.ts y src/db/supabase/backend.ts) para que
 * otros recursos (p. ej. categorías) puedan reutilizarlos sin acoplarse.
 * Se re-exportan aquí por compatibilidad con los endpoints y tests que ya
 * los importaban desde @/modules/productos/productos.service.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { Resultado } from "@/shared/utils/resultado";
import { estadoProductoSchema, eliminarProductoSchema, productoSchema, type EliminarProductoInput, type EstadoProductoInput, type ProductoInput } from "@/modules/productos/productos.schema";

// Re-exports para no romper imports existentes.
export type { Resultado } from "@/shared/utils/resultado";
export { clienteBackend } from "@/db/supabase/backend";

/** Recupera la razón de la baja más reciente para mostrarla al reactivar. */
export async function getMotivoBajaProducto(id: number): Promise<string | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auditoria")
    .select("detalle")
    .eq("tabla", "producto")
    .eq("id_registro", id)
    .eq("accion", "baja")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const detalle = data?.detalle;
  if (!detalle || typeof detalle !== "object" || Array.isArray(detalle)) return null;
  const motivo = (detalle as Record<string, unknown>).motivo;
  return typeof motivo === "string" && motivo.trim() ? motivo : null;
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

/** Valida el motivo de la eliminación lógica de UT-357. */
export function validarEliminacionProducto(body: unknown): Resultado<EliminarProductoInput> {
  const parsed = eliminarProductoSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Motivo inválido",
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

/**
 * Traduce errores de PostgreSQL/Supabase a respuestas HTTP.
 *
 * Reglas:
 *   * P0001 (RAISE EXCEPTION de nuestras RPC): el mensaje está redactado
 *     para el usuario final y se devuelve tal cual. La única excepción
 *     histórica es "El producto no existe", que conserva el 404 previo del
 *     endpoint PUT /api/productos/:id (antes de pasar a RPC).
 *   * 23505 sobre producto_proveedor: mensaje accionable específico (el
 *     genérico no dice qué par producto-proveedor chocó).
 *   * 23503, 42501 y errores técnicos: mensaje de dominio corto.
 *   * PGRST202/205/42P01: la migración de la RPC aún no se aplicó → 500
 *     con mensaje genérico (no filtra detalles al cliente).
 */
function errorBD(e: { message: string; code?: string }): Resultado<never> {
  if (e.code === "P0001") {
    // 404 para conservar el contrato previo del endpoint de edición.
    if (e.message === "El producto no existe") {
      return { ok: false, status: 404, error: e.message };
    }
    // Autorización (cambiar_estado_producto / actualizar_producto_con_proveedores).
    if (e.message.toLowerCase().includes("no tienes permiso")) {
      return { ok: false, status: 403, error: e.message };
    }
    return { ok: false, status: 400, error: e.message };
  }
  if (e.code === "23505") {
    if (e.message.toLowerCase().includes("producto_proveedor")) {
      return { ok: false, status: 409, error: "Ya existe una asociación con ese proveedor" };
    }
    return { ok: false, status: 409, error: "Ya existe un registro con esos datos" };
  }
  if (e.code === "23503") {
    return { ok: false, status: 400, error: "La categoría o el proveedor no existe" };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación (RLS)" };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
    return { ok: false, status: 500, error: "El servicio de productos no está disponible" };
  }
  return { ok: false, status: 500, error: e.message };
}

/**
 * Guarda las asociaciones de proveedores de un producto recién creado.
 *
 * Solo se invoca desde crearProducto() (Opción A1 del plan UT-27): en
 * creación no hay pares previos ni compras registradas. La actualización de
 * productos existentes va por la RPC actualizar_producto_con_proveedores,
 * que aplica diff, valida compras registradas y audita cada cambio.
 *
 * `soloActivos` (default true): rechaza proveedores inactivos o inexistentes.
 * Es la regla del criterio 5 de UT-27 para el alta. En edición la RPC aplica
 * la misma regla y además permite conservar inactivos ya asociados
 * (Decisión 4b del plan).
 */
async function guardarProveedores(
  supabase: SupabaseClient,
  idProducto: number,
  proveedores: ProductoInput["proveedores"],
  soloActivos = true,
): Promise<Resultado<null>> {
  const del = await supabase.from("producto_proveedor").delete().eq("id_producto", idProducto);
  // Si la tabla producto_proveedor aún no existe, se omite sin romper el registro
  if (del.error?.code === "PGRST205" || del.error?.code === "42P01") {
    return { ok: true, status: 200, data: null };
  }
  if (del.error) return errorBD(del.error);
  if (proveedores.length === 0) return { ok: true, status: 200, data: null };

  if (soloActivos) {
    // Comprobamos contra la BD (no solo contra el payload): un proveedor
    // pudo cambiar de estado entre el render del form y el submit.
    const ids = proveedores.map((p) => p.id_proveedor);
    const { data: activos, error: errActivos } = await supabase
      .from("proveedor")
      .select("id_proveedor")
      .in("id_proveedor", ids)
      .eq("estado", "activo");
    if (errActivos) return errorBD(errActivos);

    const activosSet = new Set((activos ?? []).map((fila) => fila.id_proveedor as number));
    const inactivo = ids.find((id) => !activosSet.has(id));
    if (inactivo !== undefined) {
      return {
        ok: false,
        status: 400,
        error: `No se puede asociar al proveedor #${inactivo}: está inactivo o ya no existe`,
      };
    }
  }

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
  const { proveedores, stock_actual: _stock, ...producto } = input;
  void _stock;
  // El catálogo no recibe existencias. El stock inicial siempre es cero y
  // solo cambia al registrar una compra, una salida o un ajuste autorizado.
  const { data, error } = await supabase
    .from("producto")
    .insert({ ...producto, estado: "activo", stock_actual: 0 })
    .select("id_producto")
    .single();
  if (error) return errorBD(error);

  const id = data.id_producto as number;
  // A1 del plan UT-27: creación sigue en TS (sin pares previos ni compras),
  // con guard defensivo que rechaza proveedores inactivos.
  const prov = await guardarProveedores(supabase, id, proveedores, true);
  if (!prov.ok) return prov;
  return { ok: true, status: 201, data: { id_producto: id } };
}

/**
 * Actualiza un producto existente y sus asociaciones de proveedores.
 *
 * El stock no se cambia al editar (solo por compras/movimientos/ajustes).
 * La operación viaja a la RPC `actualizar_producto_con_proveedores`
 * (SECURITY DEFINER, transaccional) que:
 *   - bloquea el producto y sus filas actuales de producto_proveedor,
 *   - aplica un diff (añadidos / eliminados / cambios de precio),
 *   - rechaza añadir proveedores inactivos (criterio 5 de UT-27),
 *   - rechaza quitar pares con compras registradas (criterio 4 de UT-27;
 *     las compras anuladas no cuentan — Decisión 3b),
 *   - deja una fila en auditoria por cada alta/baja/cambio de precio.
 *
 * Los errores de dominio de la RPC (RAISE EXCEPTION, P0001) se traducen a
 * HTTP 400 conservando el mensaje; los de unicidad (23505) a 409.
 * Ver supabase/migrations/20261030000000_producto_proveedores_atomicos.sql.
 */
export async function actualizarProducto(
  supabase: SupabaseClient,
  id: number,
  input: ProductoInput,
): Promise<Resultado<{ id_producto: number }>> {
  const { proveedores, stock_actual: _stock, ...cambios } = input;
  void _stock;

  const { data, error } = await supabase.rpc("actualizar_producto_con_proveedores", {
    p_id_producto: id,
    p_producto: cambios,
    p_proveedores: proveedores,
  });

  if (error) return errorBD(error);
  if (!data || typeof data !== "object") {
    // Defensivo: la RPC lanza P0001 "El producto no existe" si el id no
    // corresponde; esta rama solo se alcanzaría si la RPC devolviera null
    // sin error, cosa que no debería ocurrir.
    return { ok: false, status: 404, error: "El producto no existe" };
  }
  return { ok: true, status: 200, data: { id_producto: id } };
}

/** UT-248: da de baja o reactiva un producto y registra el cambio en auditoría. */
export async function actualizarEstadoProducto(
  supabase: SupabaseClient,
  id: number,
  estado: EstadoProductoInput["estado"],
  motivo = "",
): Promise<Resultado<{ id_producto: number; estado: EstadoProductoInput["estado"] }>> {
  const { data, error } = await supabase.rpc("cambiar_estado_producto", {
    p_id_producto: id,
    p_estado: estado,
    p_motivo: motivo.trim() || null,
  });

  if (error) return errorBD(error);
  if (!data || typeof data !== "object") return { ok: false, status: 404, error: "El producto no existe" };
  const resultado = data as { id_producto?: number; estado?: EstadoProductoInput["estado"] };
  if (!resultado.id_producto || !resultado.estado) return { ok: false, status: 500, error: "No se pudo actualizar el estado" };
  return { ok: true, status: 200, data: { id_producto: resultado.id_producto, estado: resultado.estado } };
}

/**
 * UT-356 / UT-357: retira un producto sin borrar su fila ni sus relaciones
 * históricas. El estado `fuera_de_uso` no se puede revertir desde la UI.
 */
export async function eliminarProductoLogicamente(
  supabase: SupabaseClient,
  id: number,
  motivo: string,
): Promise<Resultado<{ id_producto: number; estado: "fuera_de_uso" }>> {
  const { data, error } = await supabase.rpc("depurar_producto", {
    p_id_producto: id,
    p_motivo: motivo.trim(),
  });

  if (error) return errorBD(error);
  if (!data || typeof data !== "object") {
    return { ok: false, status: 404, error: "El producto no existe" };
  }
  const resultado = data as { id_producto?: number; estado?: string };
  if (!resultado.id_producto || resultado.estado !== "fuera_de_uso") {
    return { ok: false, status: 500, error: "No se pudo eliminar el producto" };
  }
  return {
    ok: true,
    status: 200,
    data: { id_producto: resultado.id_producto, estado: "fuera_de_uso" },
  };
}
