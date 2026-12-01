import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { NivelStock } from "@/shared/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const soles = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  minimumFractionDigits: 2,
});

export function formatSoles(value: number) {
  return soles.format(value);
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("es-PE").format(value);
}

export function formatFecha(iso: string) {
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(new Date(iso));
}

/**
 * Regla de negocio: "crítico" si el stock está en la mitad del mínimo o menos,
 * "bajo" si está en o por debajo del mínimo, "ok" en otro caso.
 */
export function nivelStock(stockActual: number, stockMinimo: number): NivelStock {
  if (stockActual <= Math.floor(stockMinimo / 2)) return "critico";
  if (stockActual <= stockMinimo) return "bajo";
  return "ok";
}

/** Valor para inputs datetime-local con la hora actual. */
export function ahoraLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** Código visible del documento de merma: MER-000012. */
export function codigoMerma(id: number) {
  return `MER-${String(id).padStart(6, "0")}`;
}

/** Código corto del producto para tablas: P-0007. */
export function codigoProducto(id: number) {
  return `P-${String(id).padStart(4, "0")}`;
}

/**
 * Resuelve el motivo final de una baja o anulación a partir de la opción
 * elegida en el select y del texto libre escrito para "Otros".
 *
 * Regla confirmada con el equipo (Opción A del plan):
 *   - "Otros" → se guarda el texto libre recortado.
 *   - Cualquier otra opción → se guarda la opción tal cual.
 *
 * No se añade prefijo ni se concatena la opción al texto libre. Si el
 * texto libre viene vacío (caso inválido, debería haberlo bloqueado el
 * schema), el llamador recibirá `""` y su propio schema lo rechazará.
 *
 * Vive en utils (y no en validations) porque es una transformación de
 * presentación: el schema de Zod solo valida `motivo: string`, y el modal
 * compartido es quien aplica esta regla antes del fetch.
 */
export function motivoFinal(opcion: string, texto: string): string {
  return opcion === "Otros" ? texto.trim() : opcion;
}
