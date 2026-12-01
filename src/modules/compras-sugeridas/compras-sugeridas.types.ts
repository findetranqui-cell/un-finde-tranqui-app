/**
 * Tipos del dominio — compras-sugeridas, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


// ---------------------------------------------------------------------------
// UT-247 · Sugerencias de compra según productos más vendidos
// ---------------------------------------------------------------------------

/**
 * Proveedor con al menos un producto bajo mínimo y ventas en el periodo
 * consultado. Se usa para poblar el selector del generador de compras.
 */
export interface ProveedorConSugerencias {
  id_proveedor: number;
  nombre: string;
  /** Cantidad de productos sugeridos de ese proveedor. Ordena el selector. */
  productos_count: number;
}

/**
 * Fila del preview de sugerencias para un proveedor concreto. Todos los
 * campos son valores de negocio: la `cantidad_sugerida` es una propuesta
 * editable en el formulario antes de crear la compra real.
 */
export interface SugerenciaCompra {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_actual: number;
  stock_minimo: number;
  cantidad_vendida: number;
  cantidad_sugerida: number;
  /** Precio de compra de referencia tomado de `producto_proveedor`. */
  precio_compra: number;
}
