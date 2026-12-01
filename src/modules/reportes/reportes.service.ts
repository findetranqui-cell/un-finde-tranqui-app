/**
 * Reporte de movimientos de inventario (HU: trazabilidad de entradas y salidas).
 * Criterio 1: sin filtros → listado completo.
 * Criterio 2: filtros por producto, tipo y periodo → solo lo que cumpla todos.
 * El filtrado se hace en la BD, no en el navegador.
 */
import "server-only";
import { z } from "zod";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";

/** Tope de seguridad para no traer la tabla entera si crece mucho. */
export const MAX_FILAS_REPORTE = 5000;

const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Fecha inválida" })
  .optional()
  .catch(undefined);

const filtrosSchema = z.object({
  producto: z.coerce.number().int().positive().optional().catch(undefined),
  tipo: z.enum(["entrada", "salida"]).optional().catch(undefined),
  desde: fecha,
  hasta: fecha,
});
export type FiltrosMovimientos = z.infer<typeof filtrosSchema>;

type Params = Record<string, string | string[] | undefined>;
const primero = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** Lee los filtros de la URL. Valores inválidos se ignoran en vez de romper la página. */
export function leerFiltros(params: Params): { filtros: FiltrosMovimientos; error?: string } {
  const filtros = filtrosSchema.parse({
    producto: primero(params.producto),
    tipo: primero(params.tipo),
    desde: primero(params.desde),
    hasta: primero(params.hasta),
  });
  if (filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) {
    return { filtros, error: "La fecha «desde» no puede ser posterior a la fecha «hasta»." };
  }
  return { filtros };
}

export function hayFiltros(f: FiltrosMovimientos) {
  return Boolean(f.producto || f.tipo || f.desde || f.hasta);
}

export type FilaReporte = {
  id_movimiento: number;
  fecha: string; // ISO en UTC (con Z)
  tipo: "entrada" | "salida";
  id_producto: number;
  producto: string;
  detalle: string; // marca · capacidad
  cantidad: number;
  motivo: string;
  responsable: string;
  observaciones: string | null;
};

export type ReporteMovimientos = {
  filas: FilaReporte[];
  truncado: boolean;
  resumen: { movimientos: number; entradas: number; salidas: number; productos: number };
};

/** La columna fecha es "timestamp" sin zona y se guarda en UTC. */
function aIsoUtc(f: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(f) ? f : `${f}Z`;
}

/**
 * Lima es UTC−5 todo el año (sin horario de verano):
 * el día YYYY-MM-DD en Lima empieza a las 05:00 UTC.
 */
function inicioDiaLimaUtc(dia: string) {
  return `${dia}T05:00:00`;
}
function siguienteDia(dia: string) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function resumir(filas: FilaReporte[]): ReporteMovimientos["resumen"] {
  const entradas = filas.filter((f) => f.tipo === "entrada").reduce((s, f) => s + f.cantidad, 0);
  const salidas = filas.filter((f) => f.tipo === "salida").reduce((s, f) => s + f.cantidad, 0);
  return {
    movimientos: filas.length,
    entradas,
    salidas,
    productos: new Set(filas.map((f) => f.id_producto)).size,
  };
}

type FilaBD = {
  id_movimiento: number;
  id_producto: number;
  tipo: "entrada" | "salida";
  cantidad: number;
  fecha: string;
  motivo: string;
  observaciones: string | null;
  producto: { nombre: string; marca: string | null; capacidad: string | null } | null;
  usuario: { nombre: string } | null;
};

export async function getReporteMovimientos(f: FiltrosMovimientos): Promise<ReporteMovimientos> {
  const desde = f.desde ? inicioDiaLimaUtc(f.desde) : undefined;
  const hastaExcl = f.hasta ? inicioDiaLimaUtc(siguienteDia(f.hasta)) : undefined;

  let filas: FilaReporte[];

  if (!supabaseConfigurado) {
    // Modo datos de prueba
    const productos = new Map(mock.productos.map((p) => [p.id_producto, p]));
    const usuarios = new Map(mock.usuarios.map((u) => [u.id_usuario, u.nombre]));
    filas = mock.movimientos
      .filter((m) => !f.producto || m.id_producto === f.producto)
      .filter((m) => !f.tipo || m.tipo === f.tipo)
      .filter((m) => !desde || new Date(m.fecha) >= new Date(`${desde}Z`))
      .filter((m) => !hastaExcl || new Date(m.fecha) < new Date(`${hastaExcl}Z`))
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((m) => {
        const p = productos.get(m.id_producto);
        return {
          id_movimiento: m.id_movimiento,
          fecha: m.fecha,
          tipo: m.tipo,
          id_producto: m.id_producto,
          producto: p?.nombre ?? `#${m.id_producto}`,
          detalle: [p?.marca, p?.capacidad].filter(Boolean).join(" · "),
          cantidad: m.cantidad,
          motivo: m.motivo,
          responsable: usuarios.get(m.id_usuario) ?? "—",
          observaciones: m.observaciones,
        };
      });
  } else {
    const supabase = await createClient();
    let q = supabase
      .from("movimiento_inventario")
      .select(
        "id_movimiento, id_producto, tipo, cantidad, fecha, motivo, observaciones, producto(nombre, marca, capacidad), usuario(nombre)",
      );
    if (f.producto) q = q.eq("id_producto", f.producto);
    if (f.tipo) q = q.eq("tipo", f.tipo);
    if (desde) q = q.gte("fecha", desde);
    if (hastaExcl) q = q.lt("fecha", hastaExcl);
    const { data, error } = await q
      .order("fecha", { ascending: false })
      .order("id_movimiento", { ascending: false })
      .limit(MAX_FILAS_REPORTE + 1);
    if (error) throw new Error(error.message);

    filas = ((data ?? []) as unknown as FilaBD[]).map((m) => ({
      id_movimiento: m.id_movimiento,
      fecha: aIsoUtc(m.fecha),
      tipo: m.tipo,
      id_producto: m.id_producto,
      producto: m.producto?.nombre ?? `#${m.id_producto}`,
      detalle: [m.producto?.marca, m.producto?.capacidad].filter(Boolean).join(" · "),
      cantidad: Number(m.cantidad),
      motivo: m.motivo,
      responsable: m.usuario?.nombre ?? "—",
      observaciones: m.observaciones,
    }));
  }

  const truncado = filas.length > MAX_FILAS_REPORTE;
  if (truncado) filas = filas.slice(0, MAX_FILAS_REPORTE);
  return { filas, truncado, resumen: resumir(filas) };
}
