/**
 * UT-74 / UT-75 / UT-76: reglas de negocio y acceso a datos para el recurso
 * "categoría", consumidas por el endpoint /api/categorias.
 *
 * Sigue la misma estructura que src/lib/productos.ts: validación Zod,
 * traducción de errores de Postgres/Supabase a respuestas HTTP y funciones
 * tipadas que devuelven un Resultado<T> consistente con el resto del backend.
 *
 * La unicidad del nombre se garantiza en dos capas:
 *   1) Comprobación previa (nombreDisponible) para devolver 409 con un
 *      mensaje claro antes de tocar la BD.
 *   2) Índice único case-insensitive en la BD (migración UT-75), que es la
 *      garantía última ante condiciones de carrera o inserciones externas.
 *
 * Sobre el manejo de errores (UT-76): el cliente NUNCA recibe mensajes
 * técnicos de PostgreSQL. `errorBD` traduce los códigos conocidos a un
 * mensaje de dominio apto para mostrar en un toast (UT-78) y registra el
 * detalle original en el log del servidor para poder diagnosticar.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "./resultado";
import { categoriaSchema, estadoCategoriaSchema, type CategoriaInput } from "./validations";
import type { Categoria } from "./types";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import * as mock from "./mock-data";

export { clienteBackend } from "./supabase/backend";

const COLUMNAS = "id_categoria, nombre, descripcion, estado";
type EstadoCategoria = Categoria["estado"];

/** Mantiene la lectura individual usada por el formulario de edición. */
export async function getCategoria(id: number): Promise<Categoria | null> {
  if (!supabaseConfigurado) return mock.categorias.find((categoria) => categoria.id_categoria === id) ?? null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("categoria").select(COLUMNAS).eq("id_categoria", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Categoria | null;
}

/** UT-75: valida el cuerpo de la petición con el mismo schema del formulario. */
export function validarCategoria(body: unknown): Resultado<CategoriaInput> {
  const parsed = categoriaSchema.safeParse(body);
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

/** Valida el cuerpo de estado usado por PATCH /api/categorias/[id]. */
export function validarEstado(body: unknown): Resultado<{ estado: EstadoCategoria }> {
  const parsed = estadoCategoriaSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Estado inválido",
      detalles: parsed.error.issues.map((issue) => ({ campo: issue.path.join("."), mensaje: issue.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

type ErrorBD = {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

/**
 * UT-76: traduce errores de PostgreSQL/Supabase a respuestas HTTP útiles.
 *
 * Reglas:
 *   * El mensaje que ve el usuario es de dominio, corto y sin jerga técnica
 *     (nada de "(RLS)", códigos SQL ni nombres de tabla interna). Debe poder
 *     mostrarse tal cual en el toast de UT-78.
 *   * El detalle técnico original se registra SIEMPRE en el log del servidor
 *     con el contexto de la operación que falló, para poder diagnosticar.
 *   * Los errores desconocidos se degradan a un mensaje genérico en el
 *     cliente y a un log con el mensaje crudo en el servidor.
 */
function errorBD(e: ErrorBD, contexto: string): Resultado<never> {
  console.error(
    `[categorias:${contexto}] error de BD`,
    JSON.stringify({ message: e.message, code: e.code, details: e.details, hint: e.hint }),
  );

  if (e.code === "23505") {
    return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };
  }
  if (e.code === "23503") {
    // UT-297: la FK producto → categoría impide borrar si aún hay productos.
    return {
      ok: false,
      status: 409,
      error: "No se puede dar de baja: la categoría tiene productos asociados. Puedes desactivarla.",
    };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para realizar esta operación" };
  }
  if (e.code === "PGRST205" || e.code === "42P01") {
    return {
      ok: false,
      status: 500,
      error: "El servicio de categorías no está disponible en este momento",
    };
  }
  return {
    ok: false,
    status: 500,
    error: "No se pudo completar la operación. Intenta nuevamente.",
  };
}

/**
 * UT-75: comprueba si un nombre de categoría está disponible, sin distinguir
 * mayúsculas ni espacios exteriores.
 *
 * `excluirId` se usa en ediciones (UT-11) para no considerar la propia fila
 * como duplicado de sí misma. En altas (POST) no se pasa.
 *
 * Es una comprobación amable para el usuario: la garantía definitiva la
 * aporta el índice único case-insensitive de la BD.
 */
export async function nombreDisponible(
  supabase: SupabaseClient,
  nombre: string,
  excluirId?: number,
): Promise<Resultado<boolean>> {
  // Escapa caracteres con significado en patrones PostgREST (mismo criterio
  // que data.ts en la búsqueda de productos).
  const patron = nombre.trim().replace(/[\\%_(),.]/g, "\\$&");

  let consulta = supabase
    .from("categoria")
    .select("id_categoria", { count: "exact", head: true })
    .ilike("nombre", patron);
  if (excluirId !== undefined) consulta = consulta.neq("id_categoria", excluirId);

  const { count, error } = await consulta;
  if (error) return errorBD(error, "nombreDisponible");
  return { ok: true, status: 200, data: (count ?? 0) === 0 };
}

/** UT-75: inserta una categoría nueva y devuelve su id. */
export async function crearCategoria(
  supabase: SupabaseClient,
  input: CategoriaInput,
): Promise<Resultado<{ id_categoria: number }>> {
  const { data, error } = await supabase
    .from("categoria")
    .insert({ ...input, estado: "activo" })
    .select("id_categoria")
    .single();

  if (error) return errorBD(error, "crearCategoria");
  return { ok: true, status: 201, data: { id_categoria: data.id_categoria as number } };
}

/** Actualiza una categoría sin permitir duplicados normalizados. */
export async function actualizarCategoria(
  supabase: SupabaseClient,
  id: number,
  input: CategoriaInput,
): Promise<Resultado<{ id_categoria: number }>> {
  const disponible = await nombreDisponible(supabase, input.nombre, id);
  if (!disponible.ok) return disponible;
  if (!disponible.data) return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };

  const { data, error } = await supabase
    .from("categoria")
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq("id_categoria", id)
    .select("id_categoria");
  if (error) return errorBD(error, "actualizarCategoria");
  if (!data || data.length === 0) return { ok: false, status: 404, error: "La categoría no existe" };
  return { ok: true, status: 200, data: { id_categoria: id } };
}

/**
 * UT-297: da de baja (elimina) una categoría.
 *
 * Regla de negocio: solo se puede dar de baja una categoría que no tenga
 * productos asociados (activos o inactivos), para no dejar productos sin
 * categoría ni romper el historial. Si tiene productos se responde 409 y se
 * sugiere desactivarla (UT-13), que es reversible.
 *
 * La FK producto.id_categoria es la garantía final: si otro usuario crea un
 * producto entre el conteo y el borrado, la BD devuelve 23503 y errorBD lo
 * traduce al mismo 409.
 */
export async function darDeBajaCategoria(
  supabase: SupabaseClient,
  id: number,
): Promise<Resultado<{ id_categoria: number }>> {
  const { count, error: errorConteo } = await supabase
    .from("producto")
    .select("id_producto", { count: "exact", head: true })
    .eq("id_categoria", id);
  if (errorConteo) return errorBD(errorConteo, "darDeBajaCategoria:conteo");
  if ((count ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      error: `No se puede dar de baja: la categoría tiene ${count} producto(s) asociados. Puedes desactivarla.`,
    };
  }

  const { data, error } = await supabase
    .from("categoria")
    .delete()
    .eq("id_categoria", id)
    .select("id_categoria");
  if (error) return errorBD(error, "darDeBajaCategoria");
  if (!data || data.length === 0) return { ok: false, status: 404, error: "La categoría no existe" };
  return { ok: true, status: 200, data: { id_categoria: id } };
}

/** Cambia únicamente el estado de una categoría. */
export async function cambiarEstadoCategoria(
  supabase: SupabaseClient,
  id: number,
  estado: EstadoCategoria,
): Promise<Resultado<{ id_categoria: number; estado: EstadoCategoria }>> {
  const { data, error } = await supabase
    .from("categoria")
    .update({ estado, updated_at: new Date().toISOString() })
    .eq("id_categoria", id)
    .select("id_categoria");
  if (error) return errorBD(error, "cambiarEstadoCategoria");
  if (!data || data.length === 0) return { ok: false, status: 404, error: "La categoría no existe" };
  return { ok: true, status: 200, data: { id_categoria: id, estado } };
}
