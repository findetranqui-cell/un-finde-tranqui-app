import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import { clienteSesionBackend } from "@/db/supabase/backend";
import { entradaSchema, type EntradaInput } from "./entrada-validation";

export function validarEntrada(body: unknown): Resultado<EntradaInput> {
  const parsed = entradaSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Datos de compra inválidos",
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

function errorBD(e: { message: string; code?: string }): Resultado<never> {
  // Las RPC usan P0001 para errores de dominio (por ejemplo, proveedor
  // inexistente o inactivo). Deben llegar al formulario como una validación
  // del cliente, no como un error interno del servidor.
  if (e.code === "P0001") return { ok: false, status: 400, error: e.message };
  if (e.code === "23505") return { ok: false, status: 409, error: "Ya existe una compra registrada con ese documento" };
  if (e.code === "23503") return { ok: false, status: 400, error: "El proveedor o uno de los productos no existe" };
  if (e.code === "42501" || e.message.toLowerCase().includes("administrador") || e.message.toLowerCase().includes("row-level security")) {
    return { ok: false, status: 403, error: e.message };
  }
  if (e.message.toLowerCase().includes("stock") || e.message.toLowerCase().includes("producto") || e.message.toLowerCase().includes("documento")) {
    return { ok: false, status: 400, error: e.message };
  }
  return { ok: false, status: 500, error: e.message };
}

export async function crearEntrada(
  supabase: SupabaseClient,
  input: EntradaInput,
): Promise<Resultado<{ id_entrada: number; subtotal: number; igv: number; total: number; lineas: number }>> {
  const { data, error } = await supabase.rpc("registrar_entrada", {
    p_id_proveedor: input.id_proveedor,
    p_tipo_documento: input.tipo_documento,
    p_serie: input.serie || null,
    // El correlativo lo asigna la RPC según fecha + tipo + serie.
    p_numero: null,
    p_fecha_documento: input.fecha_documento,
    p_igv: input.igv ?? 0,
    p_observacion: input.observacion || null,
    p_items: input.items,
  });
  if (error) return errorBD(error);
  return { ok: true, status: 201, data: data as { id_entrada: number; subtotal: number; igv: number; total: number; lineas: number } };
}

export async function anularEntrada(supabase: SupabaseClient, id: number, motivo: string): Promise<Resultado<{ id_entrada: number; estado: string }>> {
  const { data, error } = await supabase.rpc("anular_entrada", { p_id_entrada: id, p_motivo: motivo });
  if (error) return errorBD(error);
  return { ok: true, status: 200, data: data as { id_entrada: number; estado: string } };
}

export { clienteSesionBackend as clienteBackend };
