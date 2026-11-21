import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CandidatoLimpieza, TipoRegistroLimpieza } from "./types";
import type { Resultado } from "./productos";

const MESES_RETENCION = 2;

function errorBD(error: { message: string; code?: string }): Resultado<never> {
  if (error.code === "42501" || error.message.toLowerCase().includes("administrador")) {
    return { ok: false, status: 403, error: error.message };
  }
  if (error.code === "P0001") return { ok: false, status: 409, error: error.message };
  return { ok: false, status: 500, error: error.message };
}

export async function getCandidatosLimpieza(
  supabase: SupabaseClient,
  tipo?: TipoRegistroLimpieza,
): Promise<Resultado<CandidatoLimpieza[]>> {
  const { data, error } = await supabase.rpc("candidatos_limpieza_registros", {
    p_meses: MESES_RETENCION,
  });
  if (error) return errorBD(error);
  const filas = (Array.isArray(data) ? data : []) as CandidatoLimpieza[];
  return { ok: true, status: 200, data: tipo ? filas.filter((fila) => fila.tipo === tipo) : filas };
}

export async function depurarRegistro(
  supabase: SupabaseClient,
  tipo: TipoRegistroLimpieza,
  id: number,
  motivo: string,
): Promise<Resultado<{ id_registro: number; tipo: TipoRegistroLimpieza }>> {
  const funcion = tipo === "producto" ? "depurar_producto" : "depurar_proveedor";
  const parametros = tipo === "producto"
    ? { p_id_producto: id, p_motivo: motivo }
    : { p_id_proveedor: id, p_motivo: motivo };
  const { data, error } = await supabase.rpc(funcion, parametros);
  if (error) return errorBD(error);
  if (!data || typeof data !== "object") return { ok: false, status: 404, error: "El registro no existe" };
  const fila = data as { id_producto?: number; id_proveedor?: number; estado?: string };
  const idRegistro = tipo === "producto" ? fila.id_producto : fila.id_proveedor;
  if (!idRegistro || fila.estado !== "fuera_de_uso") {
    return { ok: false, status: 500, error: "No se pudo completar la depuración" };
  }
  return { ok: true, status: 200, data: { id_registro: idRegistro, tipo } };
}

export { MESES_RETENCION };
