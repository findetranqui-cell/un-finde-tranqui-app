/**
 * Tipos del dominio — usuarios y asignación de roles.
 */
import {
  ETIQUETA_ROL,
  ROLES_USUARIO,
  type RolUsuario,
  type Usuario,
} from "@/modules/auth/auth.types";

export { ETIQUETA_ROL, ROLES_USUARIO, type RolUsuario, type Usuario };

/**
 * Roles operativos asignables al crear cuentas desde la UI.
 * `administrador` se reserva para desarrollo/QA (migración 20261203000000),
 * pero se conserva en `ROLES_USUARIO` para compatibilidad al editar cuentas existentes.
 */
export const ROLES_ASIGNABLES = [
  "administrador_general",
  "vendedor",
  "almacenero",
] as const satisfies readonly RolUsuario[];

export type RolAsignable = (typeof ROLES_ASIGNABLES)[number];

export const DESCRIPCION_ROL: Record<RolUsuario, string> = {
  administrador: "Acceso total al sistema (cuenta técnica de desarrollo/QA).",
  administrador_general:
    "Acceso total: dashboard, catálogo, compras, ventas, inventario, Kardex y usuarios.",
  vendedor:
    "Ventas, anulación de sus propias ventas, consulta del catálogo de productos y dashboard de ventas y ganancia.",
  almacenero:
    "Compras (anula solo las propias), catálogo sin bajas ni creación de proveedores, inventario, mermas, ajustes, Kardex y dashboard de movimientos.",
};

export interface UsuarioRegistro extends Usuario {
  created_at: string | null;
}

export interface UsuarioDetalle extends UsuarioRegistro {
  motivo_baja: string | null;
}