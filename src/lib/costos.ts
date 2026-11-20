/**
 * Regla de valorización de mermas y ajustes especiales.
 *
 * El costo unitario de un producto es el PROMEDIO de los precios de compra
 * de todos sus proveedores (`producto_proveedor.precio_compra`), redondeado
 * a 2 decimales. Es el mismo cálculo que hace `public.costo_promedio_producto()`
 * en la base de datos: se replica aquí para que la vista previa del formulario
 * coincida con el impacto que guarda la RPC.
 *
 * Módulo puro (sin `server-only`) a propósito: lo usan los módulos de dominio
 * del servidor, los formularios cliente para las etiquetas, y los tests.
 */

/** Costo promedio de un producto y cuántos proveedores aportaron al cálculo. */
export interface ResumenCosto {
  costo: number;
  proveedores: number;
}

/** Fila de `producto_proveedor`. PostgREST puede devolver numeric como string. */
export interface FilaPrecioCompra {
  id_producto: number;
  precio_compra: number | string;
}

/** Redondeo a 2 decimales, igual que `round(numeric, 2)` en PostgreSQL. */
export function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/**
 * Agrupa las filas por producto y promedia sus precios de compra.
 * Los productos sin filas quedan FUERA del Map (no se devuelven con costo 0):
 * cada flujo decide su fallback (merma → precio de venta, ajuste → "Sin costo").
 * Las filas con precio no numérico se descartan en lugar de contaminar el promedio.
 */
export function promediarPreciosCompra(
  filas: FilaPrecioCompra[],
): Map<number, ResumenCosto> {
  const acumulado = new Map<number, { suma: number; proveedores: number }>();

  for (const fila of filas) {
    const precio = Number(fila.precio_compra);
    if (!Number.isFinite(precio)) continue;
    const actual = acumulado.get(fila.id_producto) ?? { suma: 0, proveedores: 0 };
    actual.suma += precio;
    actual.proveedores += 1;
    acumulado.set(fila.id_producto, actual);
  }

  const resultado = new Map<number, ResumenCosto>();
  for (const [id, { suma, proveedores }] of acumulado) {
    resultado.set(id, { costo: redondear2(suma / proveedores), proveedores });
  }
  return resultado;
}

/** Texto de ayuda para la UI: de dónde sale el costo mostrado. */
export function textoCostoPromedio(proveedores: number): string {
  return `Promedio de los precios de compra de ${proveedores} ${
    proveedores === 1 ? "proveedor" : "proveedores"
  }`;
}