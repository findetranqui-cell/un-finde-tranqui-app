/**
 * Tipos del dominio — proveedores, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */

import { type EstadoGeneral } from "@/shared/types";

export interface Proveedor {
  id_proveedor: number;
  nombre: string;
  ruc: string | null;
  direccion: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  estado: EstadoGeneral;
}
