// src/modules/inventario/inventario.service.ts
/**
 * Unificación de Mermas y Ajustes → módulo "Inventario"
 *
 * Combina las lecturas de mermas y ajustes en una sola lista unificada,
 * normalizada y ordenada por fecha descendente. Permite filtrar por tipo,
 * motivo, rango de fechas y búsqueda de texto.
 *
 * Decisiones:
 *   - Solo unificación de UI, no de BD (D1).
 *   - Una tabla combinada con columna "Tipo" (D2).
 *   - Paginación única sobre la lista combinada (D8).
 *   - Filtro de motivo unificado con unión de catálogos (D7).
 */
import "server-only";
import { z } from "zod";
import { getMermas, type MermaHistorial } from "@/modules/mermas/mermas.service";
import { getAjustes, type AjusteHistorial } from "@/modules/inventario/ajustes.service";
import { codigoMerma } from "@/shared/utils";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------
export type TipoInventario = "merma" | "ajuste";

/**
 * Fila unificada de inventario (merma o ajuste).
 * Normaliza ambos tipos de registros a una estructura común para la UI.
 */
export interface FilaInventario {
  /** Clave única para React: "merma-42" o "ajuste-17" */
  key: string;
  /** Tipo de registro */
  tipo: TipoInventario;
  /** ID original (id_merma o id_ajuste) */
  id: number;
  /** Fecha ISO UTC */
  fecha: string;
  /** Documento: "MER-000012" o "#42" o "—" */
  documento: string;
  /** Nombre del producto */
  producto: string;
  /** Detalle: marca · capacidad */
  detalle: string;
  /** Cantidad (valor absoluto, siempre positivo) */
  cantidad: number;
  /** Signo: merma siempre resta; ajuste según diferencia */
  signo: "-" | "+/-";
  /** Motivo del ajuste/merma */
  motivo: string;
  /** Impacto financiero: costo_total en mermas (negativo), impacto en ajustes */
  impacto: number;
  /** Nombre del responsable */
  responsable: string;
  /** Observaciones (nullable) */
  observaciones: string | null;
}

/**
 * Filtros aplicables a la lista de inventario.
 */
export interface FiltrosInventario {
  /** Búsqueda de texto (producto, detalle, documento, motivo, responsable) */
  q?: string;
  /** Tipo de registro: "merma" | "ajuste" | undefined (todos) */
  tipo?: TipoInventario;
  /** Motivo específico */
  motivo?: string;
  /** Fecha desde (YYYY-MM-DD) */
  desde?: string;
  /** Fecha hasta (YYYY-MM-DD) */
  hasta?: string;
}

// ---------------------------------------------------------------------------
// Schema de validación de filtros (query params)
// ---------------------------------------------------------------------------
const filtrosSchema = z.object({
  q: z.string().trim().optional(),
  tipo: z.enum(["merma", "ajuste"]).optional(),
  motivo: z.string().trim().optional(),
  desde: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha desde debe tener formato YYYY-MM-DD" })
    .optional(),
  hasta: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha hasta debe tener formato YYYY-MM-DD" })
    .optional(),
}).refine(
  (v) => !v.desde || !v.hasta || v.desde <= v.hasta,
  { error: "La fecha desde no puede ser mayor que la fecha hasta", path: ["desde"] }
);

// ---------------------------------------------------------------------------
// Lectura de filtros desde query params
// ---------------------------------------------------------------------------
/**
 * Lee y valida los filtros desde los search params de la URL.
 * Devuelve un objeto con los filtros válidos o un error.
 */
export function leerFiltrosInventario(
  searchParams: Record<string, string | string[] | undefined>
): { filtros: FiltrosInventario; error?: string } {
  const primero = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;

  const parsed = filtrosSchema.safeParse({
    q: primero(searchParams.q),
    tipo: primero(searchParams.tipo),
    motivo: primero(searchParams.motivo),
    desde: primero(searchParams.desde),
    hasta: primero(searchParams.hasta),
  });

  if (!parsed.success) {
    return {
      filtros: {},
      error: parsed.error.issues[0]?.message ?? "Parámetros inválidos",
    };
  }

  return { filtros: parsed.data };
}

// ---------------------------------------------------------------------------
// Normalización de mermas y ajustes
// ---------------------------------------------------------------------------
/**
 * Normaliza una merma a FilaInventario.
 */
function mermaAFila(m: MermaHistorial): FilaInventario {
  return {
    key: `merma-${m.id_merma}`,
    tipo: "merma",
    id: m.id_merma,
    fecha: m.fecha,
    documento: m.id_documento_merma !== null ? codigoMerma(m.id_documento_merma) : "—",
    producto: m.producto,
    detalle: m.marca,
    cantidad: m.cantidad,
    signo: "-",
    motivo: m.motivo,
    impacto: -m.costo_total, // negativo = pérdida
    responsable: m.responsable,
    observaciones: m.observaciones,
  };
}

/**
 * Normaliza un ajuste a FilaInventario.
 */
function ajusteAFila(a: AjusteHistorial): FilaInventario {
  return {
    key: `ajuste-${a.id_ajuste}`,
    tipo: "ajuste",
    id: a.id_ajuste,
    fecha: a.fecha,
    documento: a.id_documento !== null ? `#${a.id_documento}` : "—",
    producto: a.producto,
    detalle: a.detalle,
    cantidad: Math.abs(a.diferencia),
    signo: "+/-",
    motivo: a.motivo,
    impacto: a.impacto ?? 0,
    responsable: a.responsable,
    observaciones: a.observaciones,
  };
}

// ---------------------------------------------------------------------------
// Combinación de datos
// ---------------------------------------------------------------------------
/**
 * Obtiene la lista unificada de mermas y ajustes, normalizada y ordenada
 * por fecha descendente (con id como desempate para estabilidad).
 */
export async function getInventarioUnificado(): Promise<FilaInventario[]> {
  const [mermas, ajustes] = await Promise.all([getMermas(), getAjustes()]);

  const filas: FilaInventario[] = [
    ...mermas.map(mermaAFila),
    ...ajustes.map(ajusteAFila),
  ];

  // Ordenar por fecha descendente, con id como desempate
  filas.sort((a, b) => {
    const cmp = b.fecha.localeCompare(a.fecha);
    if (cmp !== 0) return cmp;
    return b.id - a.id;
  });

  return filas;
}

// ---------------------------------------------------------------------------
// Filtrado en memoria
// ---------------------------------------------------------------------------
/**
 * Aplica los filtros a la lista de filas.
 * El filtrado se hace en memoria porque ambas listas ya vienen completas
 * desde la BD (no hay paginación server-side).
 */
export function aplicarFiltros(
  filas: FilaInventario[],
  filtros: FiltrosInventario
): FilaInventario[] {
  const q = filtros.q?.trim().toLowerCase();
  const desde = filtros.desde ? `${filtros.desde}T00:00:00` : null;
  const hasta = filtros.hasta ? `${filtros.hasta}T23:59:59` : null;

  return filas.filter((f) => {
    // Filtro de tipo
    if (filtros.tipo && f.tipo !== filtros.tipo) return false;

    // Filtro de motivo
    if (filtros.motivo && f.motivo !== filtros.motivo) return false;

    // Filtro de fechas
    if (desde && f.fecha < desde) return false;
    if (hasta && f.fecha > hasta) return false;

    // Búsqueda de texto
    if (q) {
      const texto = [
        f.producto,
        f.detalle,
        f.documento,
        f.motivo,
        f.responsable,
        f.observaciones ?? "",
      ]
        .join(" ")
        .toLowerCase();

      if (!texto.includes(q)) return false;
    }

    return true;
  });
}

// ---------------------------------------------------------------------------
// Motivos unificados
// ---------------------------------------------------------------------------
/**
 * Devuelve la lista de motivos disponibles (unión de catálogos de mermas
 * y ajustes, más motivos presentes en los datos), deduplicada y ordenada.
 */
export function getMotivosDisponibles(filas: FilaInventario[]): string[] {
  const set = new Set<string>();

  // Agregar motivos de las filas
  for (const f of filas) {
    if (f.motivo) set.add(f.motivo);
  }

  // Ordenar alfabéticamente (locale español)
  return [...set].sort((a, b) => a.localeCompare(b, "es"));
}