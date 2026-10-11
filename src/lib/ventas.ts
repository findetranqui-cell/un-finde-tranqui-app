/**
 * Reglas de negocio y acceso a datos para el recurso "venta".
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "./resultado";
import { ventaSchema, anularVentaSchema, type VentaInput } from "./validations";

export function validarVenta(body: unknown): Resultado<VentaInput> {
  const parsed = ventaSchema.safeParse(body);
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

export function validarAnulacion(body: unknown): Resultado<{ motivo: string }> {
  const parsed = anularVentaSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Motivo inválido",
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

type ErrorBD = { message: string; code?: string };

function errorBD(e: ErrorBD, contexto: string): Resultado<never> {
  console.error(`[ventas:${contexto}]`, JSON.stringify(e));
  const mensaje = e.message ?? "";

  if (e.code === "23505") {
    return { ok: false, status: 409, error: "Conflicto de correlativo. Intenta de nuevo." };
  }
  if (e.code === "42501" || mensaje.toLowerCase().includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación" };
  }
  if (e.code === "23514") return { ok: false, status: 400, error: mensaje };
  // Reglas SUNAT de la RPC
  if (mensaje.includes("S/ 700") || mensaje.includes("razón social") || mensaje.includes("DNI") || mensaje.includes("RUC")) {
    return { ok: false, status: 400, error: mensaje };
  }
  if (mensaje.includes("Stock insuficiente")) {
    return { ok: false, status: 409, error: mensaje };
  }
  if (mensaje.includes("no está configurada") || mensaje.includes("no está registrado")) {
    return { ok: false, status: 500, error: mensaje };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
    return { ok: false, status: 500, error: "El servicio de ventas no está disponible" };
  }
  return { ok: false, status: 500, error: mensaje || "No se pudo completar la operación" };
}

export interface ContextoVenta {
  ip: string | null;
  estacion: string | null;
}

export async function crearVenta(
  supabase: SupabaseClient,
  input: VentaInput,
  contexto: ContextoVenta,
): Promise<Resultado<{ id_venta: number; serie: string; correlativo: string; total: number }>> {
  const { data, error } = await supabase.rpc("registrar_venta", {
    p_serie: "B001",
    p_tipo_doc_cliente: input.tipo_doc_cliente ?? null,
    p_cliente_documento: input.cliente_documento ?? null,
    p_cliente_nombre: input.cliente_nombre ?? null,
    p_forma_pago: input.forma_pago,
    p_observacion: input.observacion ?? null,
    p_ip: contexto.ip,
    p_estacion: contexto.estacion,
    p_items: input.items,
  });

  if (error) return errorBD(error, "crearVenta");
  const fila = Array.isArray(data) ? data[0] : data;
  if (!fila) return { ok: false, status: 500, error: "La RPC no devolvió resultado" };
  return { ok: true, status: 201, data: fila };
}

export async function editarVenta(
  supabase: SupabaseClient,
  id: number,
  input: VentaInput,
  contexto: ContextoVenta,
): Promise<Resultado<{ id_venta: number }>> {
  // Solo nos interesa el `error`: la RPC devuelve el id, pero ya lo tenemos
  // en el parámetro `id` y lo devolvemos tal cual.
  const { error } = await supabase.rpc("editar_venta", {
    p_id_venta: id,
    p_tipo_doc_cliente: input.tipo_doc_cliente ?? null,
    p_cliente_documento: input.cliente_documento ?? null,
    p_cliente_nombre: input.cliente_nombre ?? null,
    p_forma_pago: input.forma_pago,
    p_observacion: input.observacion ?? null,
    p_ip: contexto.ip,
    p_estacion: contexto.estacion,
    p_items: input.items,
  });

  if (error) return errorBD(error, "editarVenta");
  return { ok: true, status: 200, data: { id_venta: id } };
}

export async function anularVenta(
  supabase: SupabaseClient,
  id: number,
  motivo: string,
  contexto: ContextoVenta,
): Promise<Resultado<{ id_venta: number }>> {
  const { error } = await supabase.rpc("anular_venta", {
    p_id_venta: id,
    p_motivo: motivo,
    p_ip: contexto.ip,
    p_estacion: contexto.estacion,
  });
  if (error) return errorBD(error, "anularVenta");
  return { ok: true, status: 200, data: { id_venta: id } };
}
