/**
 * Tipos del dominio — compartidos, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


/**
 * Tipos del dominio, basados en el diagrama entidad-relación del informe AV1.
 * Cuando se conecte Supabase, estos tipos se pueden reemplazar por los
 * generados con: npx supabase gen types typescript --project-id <id>
 */

export type EstadoGeneral = "activo" | "inactivo";

/** Nivel de stock calculado a partir de stock_actual vs stock_minimo. */
export type NivelStock = "ok" | "bajo" | "critico";
