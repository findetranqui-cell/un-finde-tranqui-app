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
 *
 * Estado de categoría:
 *   El `PUT /api/categorias/:id` NO toca el estado (usa `CategoriaUpdateInput`).
 *   El `PATCH /api/categorias/:id` lo cambia vía la RPC
 *   `cambiar_estado_categoria` (migración 20261101000000), que exige un
 *   motivo de ≥5 caracteres al dar de baja y registra el cambio en
 *   `auditoria` en la misma transacción.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "./resultado";
import {
  categoriaSchema,
  categoriaUpdateSchema,
  estadoCategoriaSchema,
  type CategoriaInput,
  type CategoriaUpdateInput,
  type EstadoCategoriaInput,
} from "./validations";
import type { Categoria } from "./types";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import * as mock from "./mock-data";

export { clienteBackend, clienteSesionBackend } from "./supabase/backend";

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

/** UT-75: valida el cuerpo del POST /api/categorias (incluye `estado`). */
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

/**
 * Valida el cuerpo del PUT /api/categorias/:id.
 *
 * Usa `categoriaUpdateSchema` (sin `estado`) a propósito: el estado solo
 * cambia por el flujo de baja/reactivación (PATCH). Si el cliente envía
 * `estado` en el PUT, se ignora.
 */
export function validarCategoriaUpdate(body: unknown): Resultado<CategoriaUpdateInput> {
  const parsed = categoriaUpdateSchema.safeParse(body);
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

/**
 * Valida el cuerpo del PATCH /api/categorias/:id.
 *
 * El schema exige `motivo` (≥5 caracteres) cuando `estado === "inactivo"`;
 * al reactivar no se requiere motivo.
 */
/** Valida el cuerpo de estado usado por PATCH /api/categorias/[id]. */
export function validarEstado(body: unknown): Resultado<EstadoCategoriaInput> {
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
 *   * P0001 (RAISE EXCEPTION de nuestras RPC, p. ej. cambiar_estado_categoria)
 *     viene ya redactado en español para el usuario final → 400 con el texto
 *     tal cual. Sin esto, un motivo inválido o un "ya en ese estado" se
 *     degradaría a 500 genérico.
 *   * Los errores desconocidos se degradan a un mensaje genérico en el
 *     cliente y a un log con el mensaje crudo en el servidor.
 */
function errorBD(e: ErrorBD, contexto: string): Resultado<never> {
  console.error(
    `[categorias:${contexto}] error de BD`,
    JSON.stringify({ message: e.message, code: e.code, details: e.details, hint: e.hint }),
  );

  if (e.code === "P0001") {
    const status = e.message.includes("no existe") ? 404 : 400;
    return { ok: false, status, error: e.message };
  }
  if (e.code === "23505") {
    return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para realizar esta operación" };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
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

/**
 * Actualiza nombre y descripción de una categoría.
 *
 * No toca el estado: `CategoriaUpdateInput` excluye ese campo por diseño.
 * El estado se cambia solo por `cambiarEstadoCategoria()` (PATCH → RPC).
 */
export async function actualizarCategoria(
  supabase: SupabaseClient,
  id: number,
  input: CategoriaUpdateInput,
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

/** UT-297: razón de la baja más reciente, para mostrarla al reactivar. */
export async function getMotivoBajaCategoria(id: number): Promise<string | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auditoria")
    .select("detalle")
    .eq("tabla", "categoria")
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

/**
 * Cambia únicamente el estado de una categoría.
 *
 * Llama a la RPC `cambiar_estado_categoria` (SECURITY DEFINER, transaccional),
 * que valida el motivo, cambia el estado y registra la auditoría en una sola
 * transacción. La RPC usa `auth.uid()`, por lo que el endpoint debe entregar
 * un cliente con sesión.
 */
export async function cambiarEstadoCategoria(
  supabase: SupabaseClient,
  id: number,
  estado: EstadoCategoria,
  motivo = "",
): Promise<Resultado<{ id_categoria: number; estado: EstadoCategoria }>> {
  const { data, error } = await supabase.rpc("cambiar_estado_categoria", {
    p_id_categoria: id,
    p_estado: estado,
    p_motivo: motivo.trim() || null,
  });
  if (error) return errorBD(error, "cambiarEstadoCategoria");
  if (!data || typeof data !== "object") {
    return { ok: false, status: 404, error: "La categoría no existe" };
  }

  const resultado = data as { id_categoria?: number; estado?: EstadoCategoria };
  if (!resultado.id_categoria || !resultado.estado) {
    return { ok: false, status: 500, error: "No se pudo actualizar el estado" };
  }
  return {
    ok: true,
    status: 200,
    data: { id_categoria: resultado.id_categoria, estado: resultado.estado },
  };
}
