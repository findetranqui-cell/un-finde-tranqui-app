/**
 * Tipos del dominio — limpieza-registros, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


export type TipoRegistroLimpieza = "producto" | "proveedor";

/** Registro inactivo que ya superó el plazo de retención configurado. */
export interface CandidatoLimpieza {
  tipo: TipoRegistroLimpieza;
  id_registro: number;
  nombre: string;
  detalle: string | null;
  fecha_baja: string;
  dias_inactivo: number;
  motivo: string | null;
}
