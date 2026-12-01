/**
 * Tipos del dominio — mermas, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


export interface Merma {
  id_merma: number;
  id_producto: number;
  id_usuario: string;
  cantidad: number;
  motivo: string;
  fecha: string;
  costo_unitario: number;
  observaciones: string | null;
}
