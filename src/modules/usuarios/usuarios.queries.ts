/**
 * Consultas de lectura — usuarios.
 * Si .env.local no tiene Supabase, usa los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { UsuarioRegistro } from "./usuarios.types";

const COLUMNAS = "id_usuario, nombre, email, rol, estado, created_at";

export async function getUsuarios(): Promise<UsuarioRegistro[]> {
  if (!supabaseConfigurado) {
    return [...mock.usuarios]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .map((u) => ({ ...u, created_at: null }));
  }

  const supabase = await createClient();
  const res = await supabase
    .from("usuario")
    .select(COLUMNAS)
    .order("nombre");

  return check(res, "usuario") as UsuarioRegistro[];
}

export async function getUsuario(id: string): Promise<UsuarioRegistro | null> {
  if (!supabaseConfigurado) {
    const encontrado = mock.usuarios.find((u) => u.id_usuario === id);
    return encontrado ? { ...encontrado, created_at: null } : null;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("usuario")
    .select(COLUMNAS)
    .eq("id_usuario", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as UsuarioRegistro | null;
}

/** Recupera la razón de la baja más reciente para mostrarla al reactivar. */
export async function getMotivoBajaUsuario(id: string): Promise<string | null> {
  if (!supabaseConfigurado) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auditoria")
    .select("detalle")
    .eq("tabla", "usuario")
    .eq("id_registro_uuid", id)
    .eq("accion", "baja")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Si la migración de auditoría UUID aún no está aplicada, no bloquea el modal.
  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      error.message.includes("id_registro_uuid"))
  ) {
    return null;
  }
  if (error) throw new Error(error.message);

  const detalle = data?.detalle;
  if (!detalle || typeof detalle !== "object" || Array.isArray(detalle)) return null;
  const motivo = (detalle as Record<string, unknown>).motivo;
  return typeof motivo === "string" && motivo.trim() ? motivo : null;
}