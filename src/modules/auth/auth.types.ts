/**
 * Tipos del dominio — auth, según el diagrama entidad-relación.
 */

import { type EstadoGeneral } from "@/shared/types";

export const ROLES_USUARIO = [
  "administrador",
  "administrador_general",
  "vendedor",
  "almacenero",
] as const;

export type RolUsuario = (typeof ROLES_USUARIO)[number];

export const ETIQUETA_ROL: Record<RolUsuario, string> = {
  administrador: "Administrador",
  administrador_general: "Administrador General",
  vendedor: "Vendedor",
  almacenero: "Almacenero",
};

export interface Usuario {
  id_usuario: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  estado: EstadoGeneral;
}