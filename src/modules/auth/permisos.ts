import { ETIQUETA_ROL, ROLES_USUARIO, type RolUsuario } from "@/modules/auth/auth.types";

/**
 * Capacidades granulares del sistema.
 *
 * Se mantienen alineadas con los helpers RLS/RPC de Supabase
 * (20261203000001_roles_rls_y_rpcs.sql + migraciones 20261208*):
 *
 *   administrador / administrador_general → acceso total
 *   vendedor   → ventas (+ anulación de sus propias ventas), lectura de
 *                productos y dashboard limitado a "Ventas y ganancia"
 *   almacenero → compras (anulación solo de las propias), catálogo
 *                (crear/editar, sin bajas/reactivaciones ni alta de
 *                proveedores), inventario, mermas, ajustes, Kardex y
 *                dashboard limitado a "Movimientos de inventario"
 *
 * Convenciones de los permisos añadidos en el ajuste de roles:
 *   *:estado   → flujo completo de estado (baja + reactivación, PATCH).
 *                Separado de *:gestionar (crear/editar): el almacenero
 *                conserva el segundo pero no el primero.
 *   proveedores:crear → solo el alta (POST). proveedores:gestionar sigue
 *                cubriendo la pantalla de gestión y la edición (PUT).
 *   compras:anular_propias / compras:anular_todas → espejo de ventas:anular_*.
 *   dashboard:ver      → acceso a /dashboard; la variante se decide por rol
 *                en la página (vendedor: ventas/ganancia; almacenero:
 *                movimientos; admin: panel completo).
 *   dashboard:completo → panel del dueño + endpoint de productos más vendidos.
 */
export type Permiso =
  | "dashboard:ver"
  | "dashboard:completo"
  | "productos:ver"
  | "productos:gestionar"
  | "productos:estado"
  | "productos:limpiar"
  | "categorias:ver"
  | "categorias:gestionar"
  | "categorias:estado"
  | "proveedores:ver"
  | "proveedores:gestionar"
  | "proveedores:crear"
  | "proveedores:estado"
  | "proveedores:limpiar"
  | "compras:ver"
  | "compras:gestionar"
  | "compras:anular_propias"
  | "compras:anular_todas"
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
  "dashboard:completo",
  "productos:ver",
  "productos:gestionar",
  "productos:estado",
  "productos:limpiar",
  "categorias:ver",
  "categorias:gestionar",
  "categorias:estado",
  "proveedores:ver",
  "proveedores:gestionar",
  "proveedores:crear",
  "proveedores:estado",
  "proveedores:limpiar",
  "compras:ver",
  "compras:gestionar",
  "compras:anular_propias",
  "compras:anular_todas",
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
    // Dashboard del vendedor: solo la variante "Ventas y ganancia".
    // La ganancia la calcula la RPC SECURITY DEFINER dashboard_ventas_ganancia
    // (20261208000003); el vendedor NO puede leer producto_proveedor por RLS.
    "dashboard:ver",
    "productos:ver",
    "ventas:ver",
    "ventas:crear",
    "ventas:anular_propias",
  ]),
  almacenero: new Set<Permiso>([
    // Dashboard del almacenero: solo la variante "Movimientos de inventario".
    "dashboard:ver",
    "productos:ver",
    "productos:gestionar",
    "categorias:ver",
    "categorias:gestionar",
    "proveedores:ver",
    // Pantalla de proveedores + edición (PUT). El alta exige proveedores:crear
    // y la baja/reactivación exige proveedores:estado (ambos solo admin).
    "proveedores:gestionar",
    "compras:ver",
    "compras:gestionar",
    // Anulación de compras: solo las registradas por él. La RPC anular_entrada
    // (20261208000000) revalida la propiedad; el endpoint lo espeja en Fase 3.
    "compras:anular_propias",
    "kardex:ver",
    "inventario:gestionar",
  ]),
};

// Sin cambios (decisión confirmada del plan): el vendedor aterriza en su
// flujo de caja y el almacenero en compras; el Dashboard queda en el navbar.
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
 *
 * `/proveedores/nuevo` exige `proveedores:crear` (solo admin) antes de la
 * regla general de `/proveedores` (`proveedores:gestionar`, que el almacenero
 * conserva para la pantalla y la edición). `/proveedores/[id]/editar` cae en
 * la regla general a propósito.
 */
const REGLAS_RUTAS: readonly ReglaRuta[] = [
  { coincide: coincidePrefijo("/productos/nuevo"), permiso: "productos:gestionar" },
  { coincide: (p) => /^\/productos\/\d+\/editar(?:\/|$)/.test(p), permiso: "productos:gestionar" },
  { coincide: coincidePrefijo("/productos"), permiso: "productos:ver" },
  { coincide: coincidePrefijo("/categorias"), permiso: "categorias:gestionar" },
  { coincide: coincidePrefijo("/proveedores/nuevo"), permiso: "proveedores:crear" },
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