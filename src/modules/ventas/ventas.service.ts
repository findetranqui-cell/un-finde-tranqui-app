/**
 * Reglas de negocio y acceso a datos para el recurso "venta".
 *
 * La edición de ventas está prohibida: no existe `editarVenta`. Para
 * corregir una venta, se anula (revierte stock con movimientos inversos) y
 * se registra una nueva. La inmutabilidad se refuerza en la BD con la
 * ausencia de la RPC `editar_venta` y con triggers sobre `venta` y
 * `detalle_venta`.
 *
 * LÍMITE DE ANULACIONES (política interna, no normativa SUNAT):
 *   Por mes de emisión de la venta, las anulaciones no pueden superar el
 *   30 % del total, con un mínimo de 1 cuando hay al menos una venta. Se
 *   valida por dueño y globalmente. Nadie (ni admin) se salta el bloqueo.
 *   Ver `estadisticas_anulaciones_mes` en la BD.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/shared/utils/resultado";
import { ventaSchema, anularVentaSchema, type VentaInput } from "@/modules/ventas/ventas.schema";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteSesionBackend } from "@/db/supabase/backend";

// ---------------------------------------------------------------------------
// Tipos públicos del cupo de anulaciones
// ---------------------------------------------------------------------------

export interface CupoAnulacionAlcance {
  total: number;
  anuladas: number;
  cupo: number;
  restantes: number;
}

export interface CupoAnulacion {
  /** Mes al que corresponde el cupo, formato "YYYY-MM" (zona America/Lima). */
  mes: string;
  /** Cupo del usuario dueño de las ventas del mes. */
  usuario: CupoAnulacionAlcance;
  /** Cupo global de todas las ventas del mes. */
  global: CupoAnulacionAlcance;
  /** true si se puede anular una venta más en ambos ámbitos. */
  puede_anular: boolean;
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Traducción de errores de BD
// ---------------------------------------------------------------------------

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
  // Límite de anulaciones (mensaje que construye la RPC)
  if (mensaje.includes("Límite de anulaciones")) {
    return { ok: false, status: 409, error: mensaje };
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
  if (
    mensaje.includes("Solo puedes anular tus propias ventas") ||
    mensaje.includes("No tienes permiso")
  ) {
    return { ok: false, status: 403, error: mensaje };
  }
  if (e.code === "P0001") {
    return { ok: false, status: 400, error: mensaje };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
    return { ok: false, status: 500, error: "El servicio de ventas no está disponible" };
  }
  return { ok: false, status: 500, error: mensaje || "No se pudo completar la operación" };
}

// ---------------------------------------------------------------------------
// Operaciones
// ---------------------------------------------------------------------------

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

/**
 * Consulta el cupo de anulaciones del mes para un usuario. Devuelve `null`
 * cuando no hay Supabase configurado o la RPC falla (degradación silenciosa).
 *
 * Esta consulta se usa para mostrar la advertencia en la UI. La barrera
 * definitiva está dentro de `anular_venta`, que revalida con la misma
 * función `estadisticas_anulaciones_mes` antes de proceder.
 */
export async function obtenerCupoAnulacion(
  idUsuario: string,
  mes?: string,
): Promise<CupoAnulacion | null> {
  if (!supabaseConfigurado) return null;

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return null;

  const { data, error } = await cliente.data.rpc("estadisticas_anulaciones_mes", {
    p_id_usuario: idUsuario,
    p_mes: mes ?? null,
  });

  if (error) {
    // Algunas instalaciones antiguas aún no tienen la RPC. No debemos
    // romper el listado de ventas mientras se aplica la migración correctiva;
    // la RPC `anular_venta` seguirá siendo la barrera definitiva en la BD.
    if (
      error.code === "PGRST202" ||
      error.message.toLowerCase().includes("estadisticas_anulaciones_mes")
    ) {
      return null;
    }
    console.error("[ventas:obtenerCupoAnulacion]", error.message);
    return null;
  }
  const fila = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  if (!fila) return null;

  return {
    mes: String(fila.mes),
    usuario: {
      total: Number(fila.total_usuario),
      anuladas: Number(fila.anuladas_usuario),
      cupo: Number(fila.cupo_usuario),
      restantes: Number(fila.restantes_usuario),
    },
    global: {
      total: Number(fila.total_global),
      anuladas: Number(fila.anuladas_global),
      cupo: Number(fila.cupo_global),
      restantes: Number(fila.restantes_global),
    },
    puede_anular: Boolean(fila.puede_anular),
  };
}
