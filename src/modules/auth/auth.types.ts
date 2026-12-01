/**
 * Tipos del dominio — auth, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */

import { type EstadoGeneral } from "@/shared/types";

export type RolUsuario = "administrador" | "inventariado" | "dueno";

export interface Usuario {
  id_usuario: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  estado: EstadoGeneral;
}
