/**
 * UT-20, UT-23, UT-26, UT-27, UT-28: lógica de backend para proveedores,
 * usada por /api/proveedores, /api/proveedores/[id] y las páginas del módulo.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { proveedorSchema, estadoProveedorSchema, type EstadoProveedorInput, type ProveedorInput } from "@/modules/proveedores/proveedores.schema";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import * as mock from "@/db/mock-data";
import type { Resultado } from "@/modules/productos/productos.service";

export { clienteBackend } from "@/modules/productos/productos.service";

const COLUMNAS = "id_proveedor, nombre, ruc, direccion, contacto, telefono, email, estado";
type Estado = Proveedor["estado"];
export type ProveedorConConteo = Proveedor & { productos: number };

/**
 * Todos los proveedores (activos e inactivos) con cuántos productos surten.
 * getProveedores() de data.ts se mantiene para el formulario de productos.
 */
export async function getProveedoresTodos(): Promise<ProveedorConConteo[]> {
  if (!supabaseConfigurado) return mock.proveedores.map((p) => ({ ...p, productos: 0 }));
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proveedor")
    .select(`${COLUMNAS}, producto_proveedor(producto(estado))`)
    .neq("estado", "fuera_de_uso")
    .order("id_proveedor");
  if (error) throw new Error(error.message);
  return (data ?? []).map((fila) => {
    const { producto_proveedor, ...p } = fila as unknown as Proveedor & {
      producto_proveedor: Array<{
        producto: { estado: string } | { estado: string }[] | null;
      }> | null;
    };
    const productos = (producto_proveedor ?? []).filter((relacion) => {
      const producto = Array.isArray(relacion.producto)
        ? relacion.producto[0]
        : relacion.producto;
      return producto?.estado !== "fuera_de_uso";
    }).length;
    return { ...p, productos };
  });
}

/** Un proveedor por ID (null si no existe). */
export async function getProveedor(id: number): Promise<Proveedor | null> {
  if (!supabaseConfigurado) return mock.proveedores.find((p) => p.id_proveedor === id) ?? null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("proveedor").select(COLUMNAS).eq("id_proveedor", id).neq("estado", "fuera_de_uso").maybeSingle();
  if (error) throw new Error(error.message);
  return data as Proveedor | null;
}

/** Recupera la razón de la baja más reciente para mostrarla al reactivar. */
export async function getMotivoBajaProveedor(id: number): Promise<string | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auditoria")
    .select("detalle")
    .eq("tabla", "proveedor")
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

function errorValidacion(issues: { path: PropertyKey[]; message: string }[]): Resultado<never> {
  return {
    ok: false,
    status: 400,
    error: issues[0]?.message ?? "Datos inválidos",
    detalles: issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
  };
}

export function validarProveedor(body: unknown): Resultado<ProveedorInput> {
  const parsed = proveedorSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

export function validarEstado(body: unknown): Resultado<EstadoProveedorInput> {
  const parsed = estadoProveedorSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

function errorBD(e: { message: string; code?: string }): Resultado<never> {
  if (e.code === "23505") {
    return {
      ok: false,
      status: 409,
      error: e.message.toLowerCase().includes("ruc") ? "Ya existe un proveedor con ese RUC" : "Ya existe un proveedor con ese nombre",
    };
  }
  if (e.code === "23503") {
    return {
      ok: false,
      status: 409,
      error: "No se puede eliminar: el proveedor tiene productos o precios asociados",
    };
  }
  if (e.code === "P0001") {
    return {
      ok: false,
      status: e.message.toLowerCase().includes("no tienes permiso") ? 403 : 400,
      error: e.message,
    };
  }
  if (e.code === "42501" || e.message.includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación (RLS)" };
  }
  return { ok: false, status: 500, error: e.message };
}

/** Solo la dirección es opcional; los demás datos llegan completos tras validar. */
function aFila(input: ProveedorInput) {
  return {
    nombre: input.nombre,
    ruc: input.ruc,
    direccion: input.direccion || null,
    contacto: input.contacto,
    telefono: input.telefono,
    email: input.email,
    estado: input.estado,
  };
}

async function rucDuplicado(
  supabase: SupabaseClient,
  ruc: string,
  excluirId?: number,
): Promise<Resultado<boolean>> {
  if (!ruc) return { ok: true, status: 200, data: false };
  let q = supabase.from("proveedor").select("id_proveedor").eq("ruc", ruc).limit(1);
  if (excluirId) q = q.neq("id_proveedor", excluirId);
  const { data, error } = await q;
  if (error) return errorBD(error);
  return { ok: true, status: 200, data: (data?.length ?? 0) > 0 };
}

/** Evita duplicados sin importar mayúsculas. */
async function nombreDuplicado(
  supabase: SupabaseClient,
  nombre: string,
  excluirId?: number,
): Promise<Resultado<boolean>> {
  const patron = nombre.replace(/[%_\\]/g, "\\$&"); // ilike trata % y _ como comodines
  let q = supabase.from("proveedor").select("id_proveedor").ilike("nombre", patron).limit(1);
  if (excluirId) q = q.neq("id_proveedor", excluirId);
  const { data, error } = await q;
  if (error) return errorBD(error);
  return { ok: true, status: 200, data: (data?.length ?? 0) > 0 };
}

export async function crearProveedor(
  supabase: SupabaseClient,
  input: ProveedorInput,
): Promise<Resultado<{ id_proveedor: number }>> {
  const dup = await nombreDuplicado(supabase, input.nombre);
  if (!dup.ok) return dup;
  if (dup.data) return { ok: false, status: 409, error: "Ya existe un proveedor con ese nombre" };
  const dupRuc = await rucDuplicado(supabase, input.ruc);
  if (!dupRuc.ok) return dupRuc;
  if (dupRuc.data) return { ok: false, status: 409, error: "Ya existe un proveedor con ese RUC" };

  const { data, error } = await supabase
    .from("proveedor")
    .insert({ ...aFila(input), estado: "activo" })
    .select("id_proveedor")
    .single();
  if (error) return errorBD(error);
  return { ok: true, status: 201, data: { id_proveedor: data.id_proveedor as number } };
}

export async function actualizarProveedor(
  supabase: SupabaseClient,
  id: number,
  input: ProveedorInput,
): Promise<Resultado<{ id_proveedor: number }>> {
  const dup = await nombreDuplicado(supabase, input.nombre, id);
  if (!dup.ok) return dup;
  if (dup.data) return { ok: false, status: 409, error: "Ya existe un proveedor con ese nombre" };

  const dupRuc = await rucDuplicado(supabase, input.ruc, id);
  if (!dupRuc.ok) return dupRuc;
  if (dupRuc.data) return { ok: false, status: 409, error: "Ya existe un proveedor con ese RUC" };
  
  const { estado: _estado, ...cambios } = aFila(input);
  void _estado;

  const { data, error } = await supabase
    .from("proveedor")
    .update({ ...cambios, updated_at: new Date().toISOString() })
    .eq("id_proveedor", id)
    .select("id_proveedor");

  if (error) return errorBD(error);
  if (!data || data.length === 0) return { ok: false, status: 404, error: "El proveedor no existe" };
  return { ok: true, status: 200, data: { id_proveedor: id } };
}

export async function cambiarEstadoProveedor(
  supabase: SupabaseClient,
  id: number,
  estado: Estado,
  motivo = "",
): Promise<Resultado<{ id_proveedor: number; estado: Estado }>> {
  const { data, error } = await supabase.rpc("cambiar_estado_proveedor", {
    p_id_proveedor: id,
    p_estado: estado,
    p_motivo: motivo.trim() || null,
  });
  if (error) return errorBD(error);
  if (!data || typeof data !== "object") return { ok: false, status: 404, error: "El proveedor no existe" };
  const resultado = data as { id_proveedor?: number; estado?: Estado };
  if (!resultado.id_proveedor || !resultado.estado) return { ok: false, status: 500, error: "No se pudo actualizar el estado" };
  return { ok: true, status: 200, data: { id_proveedor: resultado.id_proveedor, estado: resultado.estado } };
}

export async function eliminarProveedor(
  supabase: SupabaseClient,
  id: number,
): Promise<Resultado<{ id_proveedor: number; estado: "fuera_de_uso" }>> {
  const { data, error } = await supabase.rpc("depurar_proveedor", {
    p_id_proveedor: id,
    p_motivo: "Depuración solicitada desde limpieza de registros",
  });
  if (error) return errorBD(error);
  if (!data || typeof data !== "object") return { ok: false, status: 404, error: "El proveedor no existe" };
  const resultado = data as { id_proveedor?: number; estado?: string };
  if (!resultado.id_proveedor || resultado.estado !== "fuera_de_uso") return { ok: false, status: 500, error: "No se pudo depurar el proveedor" };
  return { ok: true, status: 200, data: { id_proveedor: resultado.id_proveedor, estado: "fuera_de_uso" } };
}
