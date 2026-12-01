/**
 * Tipos del dominio — categorias, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */

import { type EstadoGeneral } from "@/shared/types";

export interface Categoria {
  id_categoria: number;
  nombre: string;
  descripcion: string | null;
  estado: EstadoGeneral;
}
