import { ETIQUETA_ROL, ROLES_USUARIO, type RolUsuario } from "@/modules/auth/auth.types";

/**
 * Capacidades granulares del sistema.
 * Se mantienen alineadas con los helpers RLS/RPC de Supabase:
 *   - administrador / administrador_general → acceso total
 *   - vendedor   → ventas (+ anulación de sus propias ventas) + lectura de productos
 *   - almacenero → compras, catálogo (sin limpieza), inventario, mermas, ajustes y Kardex
 */
export type Permiso =
  | "dashboard:ver"
  | "productos:ver"
  | "productos:gestionar"
  | "productos:limpiar"
  | "categorias:ver"
  | "categorias:gestionar"
  | "proveedores:ver"
  | "proveedores:gestionar"
  | "proveedores:limpiar"
  | "compras:ver"
  | "compras:gestionar"
  | "ventas:ver"
  | "ventas:crear"
  | "ventas:anular_propias"
  | "ventas:anular_todas"
  | "kardex:ver"
  | "inventario:gestionar"
  | "reportes:ver"
  | "usuarios:gestionar";

const PERMISOS_ADMIN: ReadonlySet<Permiso> = new Set<Permiso>([
  "dashboard:ver",
  "productos:ver",
  "productos:gestionar",
  "productos:limpiar",
  "categorias:ver",
  "categorias:gestionar",
  "proveedores:ver",
  "proveedores:gestionar",
  "proveedores:limpiar",
  "compras:ver",
  "compras:gestionar",
  "ventas:ver",
  "ventas:crear",
  "ventas:anular_propias",
  "ventas:anular_todas",
  "kardex:ver",
  "inventario:gestionar",
  "reportes:ver",
  "usuarios:gestionar",
]);

export const PERMISOS_POR_ROL: Record<RolUsuario, ReadonlySet<Permiso>> = {
  administrador: PERMISOS_ADMIN,
  administrador_general: PERMISOS_ADMIN,
  vendedor: new Set<Permiso>([
    "productos:ver",
    "ventas:ver",
    "ventas:crear",
    "ventas:anular_propias",
  ]),
  almacenero: new Set<Permiso>([
    "productos:ver",
    "productos:gestionar",
    "categorias:ver",
    "categorias:gestionar",
    "proveedores:ver",
    "proveedores:gestionar",
    "compras:ver",
    "compras:gestionar",
    "kardex:ver",
    "inventario:gestionar",
  ]),
};

export const RUTA_INICIAL_POR_ROL: Record<RolUsuario, string> = {
  administrador: "/dashboard",
  administrador_general: "/dashboard",
  vendedor: "/ventas",
  almacenero: "/entradas",
};

type ReglaRuta = {
  coincide: (pathname: string) => boolean;
  permiso: Permiso;
};

const coincidePrefijo = (prefijo: string) => (pathname: string) =>
  pathname === prefijo || pathname.startsWith(`${prefijo}/`);

/**
 * Ordenado de rutas más específicas a más generales.
 * Ej.: `/productos/nuevo` y `/productos/[id]/editar` exigen `productos:gestionar`
 * antes de evaluar `/productos` (`productos:ver`).
 */
const REGLAS_RUTAS: readonly ReglaRuta[] = [
  { coincide: coincidePrefijo("/productos/nuevo"), permiso: "productos:gestionar" },
  { coincide: (p) => /^\/productos\/\d+\/editar(?:\/|$)/.test(p), permiso: "productos:gestionar" },
  { coincide: coincidePrefijo("/productos"), permiso: "productos:ver" },
  { coincide: coincidePrefijo("/categorias"), permiso: "categorias:gestionar" },
  { coincide: coincidePrefijo("/proveedores"), permiso: "proveedores:gestionar" },
  { coincide: coincidePrefijo("/entradas/nueva"), permiso: "compras:gestionar" },
  { coincide: coincidePrefijo("/entradas"), permiso: "compras:ver" },
  { coincide: coincidePrefijo("/compras-sugeridas/nueva"), permiso: "compras:gestionar" },
  { coincide: coincidePrefijo("/compras-sugeridas"), permiso: "compras:ver" },
  { coincide: coincidePrefijo("/ventas/nueva"), permiso: "ventas:crear" },
  { coincide: coincidePrefijo("/ventas"), permiso: "ventas:ver" },
  { coincide: coincidePrefijo("/movimientos/nuevo"), permiso: "inventario:gestionar" },
  { coincide: coincidePrefijo("/movimientos"), permiso: "kardex:ver" },
  { coincide: coincidePrefijo("/inventario"), permiso: "inventario:gestionar" },
  { coincide: coincidePrefijo("/mermas"), permiso: "inventario:gestionar" },
  { coincide: coincidePrefijo("/ajustes"), permiso: "inventario:gestionar" },
  { coincide: coincidePrefijo("/dashboard"), permiso: "dashboard:ver" },
  { coincide: coincidePrefijo("/reportes"), permiso: "reportes:ver" },
  { coincide: coincidePrefijo("/usuarios"), permiso: "usuarios:gestionar" },
];

export function esRolValido(rol: unknown): rol is RolUsuario {
  return typeof rol === "string" && (ROLES_USUARIO as readonly string[]).includes(rol);
}

export function tienePermiso(rol: string | null | undefined, permiso: Permiso): boolean {
  if (!esRolValido(rol)) return false;
  return PERMISOS_POR_ROL[rol].has(permiso);
}

export function tieneAlgunPermiso(
  rol: string | null | undefined,
  permisos: readonly Permiso[],
): boolean {
  return permisos.some((permiso) => tienePermiso(rol, permiso));
}

export function rutaInicialParaRol(rol: string | null | undefined): string {
  if (!esRolValido(rol)) return "/login";
  return RUTA_INICIAL_POR_ROL[rol];
}

export function puedeAccederRuta(rol: string | null | undefined, pathname: string): boolean {
  if (!esRolValido(rol)) return false;
  const regla = REGLAS_RUTAS.find((r) => r.coincide(pathname));
  // Si no hay regla declarada para la ruta, se deja pasar para que Next.js resuelva 404.
  if (!regla) return true;
  return tienePermiso(rol, regla.permiso);
}

export function etiquetaRol(rol: string | null | undefined): string {
  if (!esRolValido(rol)) return rol || "—";
  return ETIQUETA_ROL[rol];
}