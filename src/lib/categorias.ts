/**
 * UT-9 a UT-13: lógica de backend para categorías, usada por los endpoints
 * /api/categorias y /api/categorias/[id].
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { categoriaSchema, estadoCategoriaSchema, type CategoriaInput } from "./validations";
import type { Categoria } from "./types";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";
import * as mock from "./mock-data";
import type { Resultado } from "./productos";

export { clienteBackend } from "./productos";

const COLUMNAS = "id_categoria, nombre, descripcion, estado";
type Estado = Categoria["estado"];

/** Una categoría por ID (null si no existe). */
export async function getCategoria(id: number): Promise<Categoria | null> {
  if (!supabaseConfigurado) return mock.categorias.find((c) => c.id_categoria === id) ?? null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("categoria").select(COLUMNAS).eq("id_categoria", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Categoria | null;
}

function errorValidacion(issues: { path: PropertyKey[]; message: string }[]): Resultado<never> {
  return {
    ok: false,
    status: 400,
    error: issues[0]?.message ?? "Datos inválidos",
    detalles: issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
  };
}

export function validarCategoria(body: unknown): Resultado<CategoriaInput> {
  const parsed = categoriaSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

export function validarEstado(body: unknown): Resultado<{ estado: Estado }> {
  const parsed = estadoCategoriaSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

function errorBD(e: { message: string; code?: string }): Resultado<never> {
  if (e.code === "23505") return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación (RLS)" };
  }
  return { ok: false, status: 500, error: e.message };
}

/** Evita duplicados sin importar mayúsculas ("vino" = "Vino"). */
async function nombreDuplicado(
  supabase: SupabaseClient,
  nombre: string,
  excluirId?: number,
): Promise<Resultado<boolean>> {
  const patron = nombre.replace(/[%_\\]/g, "\\$&"); // ilike trata % y _ como comodines
  let q = supabase.from("categoria").select("id_categoria").ilike("nombre", patron).limit(1);
  if (excluirId) q = q.neq("id_categoria", excluirId);
  const { data, error } = await q;
  if (error) return errorBD(error);
  return { ok: true, status: 200, data: (data?.length ?? 0) > 0 };
}

export async function crearCategoria(
  supabase: SupabaseClient,
  input: CategoriaInput,
): Promise<Resultado<{ id_categoria: number }>> {
  const dup = await nombreDuplicado(supabase, input.nombre);
  if (!dup.ok) return dup;
  if (dup.data) return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };

  const fila = { ...input, descripcion: input.descripcion || null };
  const { data, error } = await supabase.from("categoria").insert(fila).select("id_categoria").single();
  if (error) return errorBD(error);
  return { ok: true, status: 201, data: { id_categoria: data.id_categoria as number } };
}

export async function actualizarCategoria(
  supabase: SupabaseClient,
  id: number,
  input: CategoriaInput,
): Promise<Resultado<{ id_categoria: number }>> {
  const dup = await nombreDuplicado(supabase, input.nombre, id);
  if (!dup.ok) return dup;
  if (dup.data) return { ok: false, status: 409, error: "Ya existe una categoría con ese nombre" };

  const { data, error } = await supabase
    .from("categoria")
    .update({ ...input, descripcion: input.descripcion || null })
    .eq("id_categoria", id)
    .select("id_categoria");
  if (error) return errorBD(error);
  if (!data || data.length === 0) return { ok: false, status: 404, error: "La categoría no existe" };
  return { ok: true, status: 200, data: { id_categoria: id } };
}

export async function cambiarEstadoCategoria(
  supabase: SupabaseClient,
  id: number,
  estado: Estado,
): Promise<Resultado<{ id_categoria: number; estado: Estado }>> {
  const { data, error } = await supabase
    .from("categoria")
    .update({ estado })
    .eq("id_categoria", id)
    .select("id_categoria");
  if (error) return errorBD(error);
  if (!data || data.length === 0) return { ok: false, status: 404, error: "La categoría no existe" };
  return { ok: true, status: 200, data: { id_categoria: id, estado } };
}
