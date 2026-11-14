/**
 * UT-32 / UT-37 / UT-35: ajustes de inventario.
 *
 * Lectura (UT-32 / UT-37):
 *   - `getAjustes()` — historial en `/ajustes`. Extendido en UT-35 con
 *     `id_documento`, `costo_unitario` e `impacto` (todos nullable para
 *     mantener compatibilidad con registros antiguos).
 *   - `getCostosVigentes()` — helper para que la UI muestre el costo
 *     unitario vigente de cada producto (CA 1 del HU).
 *
 * Escritura (UT-35):
 *   - `validarAjusteEspecial()` — Zod compartido con el cliente.
 *   - `crearAjusteEspecial()` — llama a la RPC transaccional
 *     `registrar_ajuste_especial` (ver migración
 *     `20261103000001_rpc_ajuste_especial.sql`).
 *
 * El flujo single-product de UT-25/UT-29 sigue funcionando por la Server
 * Action `registrarAjuste` (en `app/actions/inventario.ts`) y la RPC
 * `registrar_ajuste`; se elimina en la limpieza posterior (Fase 11).
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "./resultado";
import {
  ajusteEspecialSchema,
  type AjusteEspecialInput,
} from "./validations";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export type AjusteHistorial = {
  id_ajuste: number;
  fecha: string; // ISO en UTC
  producto: string;
  detalle: string; // marca · capacidad
  stock_anterior: number;
  stock_fisico: number; // stock resultante
  diferencia: number; // físico − anterior (negativo = faltante)
  motivo: string;
  responsable: string;
  observaciones: string | null;
  /** UT-35: documento que agrupó esta línea. Null en ajustes antiguos. */
  id_documento: number | null;
  /** UT-35: costo unitario vigente aplicado. Null si no había proveedor. */
  costo_unitario: number | null;
  /** UT-35: impacto financiero de la línea. Null en ajustes antiguos. */
  impacto: number | null;
};

export interface ContextoAjuste {
  ip: string | null;
  estacion: string | null;
}

export interface ResultadoAjuste {
  id_documento: number;
  lineas: number;
  impacto: number;
}

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------

type Fila = {
  id_ajuste: number;
  fecha: string;
  stock_anterior: number;
  stock_fisico: number;
  diferencia: number;
  motivo: string;
  observaciones: string | null;
  id_documento: number | null;
  costo_unitario: number | string | null;
  impacto: number | string | null;
  producto: { nombre: string; marca: string | null; capacidad: string | null } | null;
  usuario: { nombre: string } | null;
};

type FilaLegacy = Omit<Fila, "id_documento" | "costo_unitario" | "impacto">;

/**
 * La columna fecha es "timestamp" (sin zona) y la RPC guarda en UTC.
 * Se normaliza a ISO con sufijo Z para que el navegador la convierta bien.
 */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

function aNumberOrNull(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Lectura · historial de ajustes
// ---------------------------------------------------------------------------

export async function getAjustes(): Promise<AjusteHistorial[]> {
  if (!supabaseConfigurado) return [];
  const supabase = await createClient();

  const principal = await supabase
    .from("ajuste_inventario")
    .select(
      "id_ajuste, fecha, stock_anterior, stock_fisico, diferencia, motivo, observaciones, id_documento, costo_unitario, impacto, producto(nombre, marca, capacidad), usuario(nombre)",
    )
    .order("fecha", { ascending: false })
    .order("id_ajuste", { ascending: false });

  // Fallback tolerante: si la migración UT-35 aún no se aplicó en este
  // entorno, PostgREST devuelve PGRST204 (columna inexistente) y la página
  // de historial dejaría de funcionar. En ese caso leemos sin las columnas
  // nuevas y las rellenamos con null. Es el mismo criterio que usa
  // `data.ts` con `isc_pct`.
  if (
    principal.error &&
    (principal.error.code === "PGRST204" ||
      principal.error.message.includes("id_documento") ||
      principal.error.message.includes("costo_unitario") ||
      principal.error.message.includes("impacto"))
  ) {
    const fallback = await supabase
      .from("ajuste_inventario")
      .select(
        "id_ajuste, fecha, stock_anterior, stock_fisico, diferencia, motivo, observaciones, producto(nombre, marca, capacidad), usuario(nombre)",
      )
      .order("fecha", { ascending: false })
      .order("id_ajuste", { ascending: false });
    if (fallback.error) throw new Error(fallback.error.message);

    return ((fallback.data ?? []) as unknown as FilaLegacy[]).map((f) => ({
      id_ajuste: f.id_ajuste,
      fecha: aIsoUtc(f.fecha),
      producto: f.producto?.nombre ?? "—",
      detalle: [f.producto?.marca, f.producto?.capacidad].filter(Boolean).join(" · "),
      stock_anterior: f.stock_anterior,
      stock_fisico: f.stock_fisico,
      diferencia: f.diferencia,
      motivo: f.motivo,
      responsable: f.usuario?.nombre ?? "—",
      observaciones: f.observaciones,
      id_documento: null,
      costo_unitario: null,
      impacto: null,
    }));
  }
  if (principal.error) throw new Error(principal.error.message);

  return ((principal.data ?? []) as unknown as Fila[]).map((f) => ({
    id_ajuste: f.id_ajuste,
    fecha: aIsoUtc(f.fecha),
    producto: f.producto?.nombre ?? "—",
    detalle: [f.producto?.marca, f.producto?.capacidad].filter(Boolean).join(" · "),
    stock_anterior: f.stock_anterior,
    stock_fisico: f.stock_fisico,
    diferencia: f.diferencia,
    motivo: f.motivo,
    responsable: f.usuario?.nombre ?? "—",
    observaciones: f.observaciones,
    id_documento: f.id_documento,
    costo_unitario: aNumberOrNull(f.costo_unitario),
    impacto: aNumberOrNull(f.impacto),
  }));
}

// ---------------------------------------------------------------------------
// Escritura · ajuste especial (UT-35)
// ---------------------------------------------------------------------------

/** Valida el cuerpo del POST /api/ajustes con el schema Zod compartido. */
export function validarAjusteEspecial(body: unknown): Resultado<AjusteEspecialInput> {
  const parsed = ajusteEspecialSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "Datos del ajuste inválidos",
      detalles: parsed.error.issues.map((i) => ({
        campo: i.path.join("."),
        mensaje: i.message,
      })),
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

type ErrorBD = { message: string; code?: string };

/**
 * Traduce errores de PostgreSQL/Supabase a respuestas HTTP.
 *
 * Mismas reglas que el resto del proyecto (`categorias.ts`/`productos.ts`):
 *   * P0001 → 400 con el mensaje tal cual: las RAISE EXCEPTION de la RPC
 *     están redactadas para el usuario final (CA 3, CA 4, "No hay
 *     diferencias para aplicar", etc.).
 *   * 23505 → 409 (no debería ocurrir en esta RPC; se mantiene por
 *     consistencia con el resto de módulos).
 *   * 23503 → 400 (FK: producto inexistente o borrado en paralelo).
 *   * 42501 / RLS → 403.
 *   * PGRST202/PGRST205/42P01 → 500 genérico (migración no aplicada);
 *     no se filtra el detalle técnico al cliente.
 *   * Resto → 500 con el mensaje crudo (queda en el log del servidor).
 */
function errorBD(e: ErrorBD): Resultado<never> {
  console.error("[ajustes:errorBD]", JSON.stringify(e));

  if (e.code === "P0001") {
    return { ok: false, status: 400, error: e.message };
  }
  if (e.code === "23505") {
    return { ok: false, status: 409, error: "Ya existe un registro con esos datos" };
  }
  if (e.code === "23503") {
    return { ok: false, status: 400, error: "Uno de los productos no existe" };
  }
  if (e.code === "42501" || e.message.toLowerCase().includes("row-level security")) {
    return { ok: false, status: 403, error: "No tienes permiso para esta operación" };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
    return { ok: false, status: 500, error: "El servicio de ajustes no está disponible" };
  }
  return { ok: false, status: 500, error: e.message || "No se pudo completar la operación" };
}

/**
 * Ejecuta la RPC `registrar_ajuste_especial`.
 *
 * El cliente de Supabase debe ser el que conserva el JWT
 * (`clienteSesionBackend`): la RPC es SECURITY DEFINER y lee `auth.uid()`
 * al inicio. Es el mismo patrón que `entradas.ts`, `ventas.ts` y
 * `productos/[id]/route.ts` (ver README, sección "Convenciones de la API").
 */
export async function crearAjusteEspecial(
  supabase: SupabaseClient,
  input: AjusteEspecialInput,
  contexto: ContextoAjuste,
): Promise<Resultado<ResultadoAjuste>> {
  const { data, error } = await supabase.rpc("registrar_ajuste_especial", {
    p_items: input.items,
    p_observacion: input.observacion ?? null,
    p_ip: contexto.ip,
    p_estacion: contexto.estacion,
  });
  if (error) return errorBD(error);

  // La RPC devuelve un objeto jsonb (no una TABLE), pero algunos drivers
  // de PostgREST lo envuelven en un array de un elemento: normalizamos.
  const fila = (Array.isArray(data) ? data[0] : data) as
    | { id_documento?: number; lineas?: number; impacto?: number | string }
    | null
    | undefined;

  if (!fila || typeof fila.id_documento !== "number") {
    return { ok: false, status: 500, error: "La RPC no devolvió un documento válido" };
  }

  const impacto = Number(fila.impacto);
  return {
    ok: true,
    status: 201,
    data: {
      id_documento: fila.id_documento,
      lineas: Number(fila.lineas ?? 0),
      impacto: Number.isFinite(impacto) ? impacto : 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Lectura auxiliar · costo vigente por producto (CA 1 del HU)
// ---------------------------------------------------------------------------

type FilaCosto = {
  id_producto: number;
  precio_compra: number | string;
  fecha_actualizacion: string | null;
  id_producto_proveedor: number;
};

/**
 * Devuelve, para cada producto solicitado, el `precio_compra` más reciente
 * registrado en `producto_proveedor`. Es el mismo criterio que aplica la
 * RPC `registrar_ajuste_especial` para calcular el impacto, y el que ya
 * usa `panel.ts` para la ganancia.
 *
 * Productos sin proveedor asociado quedan FUERA del Map: la UI los trata
 * como "Sin costo" (no como costo 0, que la BD no admite por el CHECK
 * `precio_compra > 0`).
 *
 * Tolera ausencia de la tabla (PGRST205/42P01) devolviendo un Map vacío,
 * igual que `getSugerenciasCompra` en `data.ts`.
 */
export async function getCostosVigentes(
  idsProducto: number[],
): Promise<Map<number, number>> {
  const resultado = new Map<number, number>();
  if (!supabaseConfigurado || idsProducto.length === 0) return resultado;

  const supabase = await createClient();
  const res = await supabase
    .from("producto_proveedor")
    .select("id_producto, precio_compra, fecha_actualizacion, id_producto_proveedor")
    .in("id_producto", idsProducto)
    .order("fecha_actualizacion", { ascending: false })
    .order("id_producto_proveedor", { ascending: false });
  if (res.error) {
    if (res.error.code === "PGRST205" || res.error.code === "42P01") return resultado;
    throw new Error(res.error.message);
  }

  // Como la consulta ya viene ordenada por fecha DESC, la primera fila que
  // veamos para cada id_producto es la más reciente: nos quedamos con ella.
  for (const fila of (res.data ?? []) as unknown as FilaCosto[]) {
    if (resultado.has(fila.id_producto)) continue;
    const precio = Number(fila.precio_compra);
    if (Number.isFinite(precio)) resultado.set(fila.id_producto, precio);
  }
  return resultado;
}