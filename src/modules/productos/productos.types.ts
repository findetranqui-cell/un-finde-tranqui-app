/**
 * Tipos del dominio — productos, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */

import { type EstadoGeneral } from "@/shared/types";

export interface Producto {
  id_producto: number;
  id_categoria: number;
  nombre: string;
  marca: string;
  capacidad: string;
  anada: number;
  stock_actual: number;
  stock_minimo: number;
  precio_venta: number;
  /** Impuesto selectivo aplicable al producto (cero cuando no corresponde). */
  isc_pct?: number;
  /** Los productos fuera de uso no forman parte del modelo visible de la aplicación. */
  estado: EstadoGeneral;
}

/** Producto con el nombre de su categoría (lo que devolvería un JOIN). */
export interface ProductoConCategoria extends Producto {
  categoria: string;
  /** Proveedor(es) asociados al catálogo, mostrado en la lista de productos. */
  proveedor?: string;
}

export interface ProductoProveedor {
  id_producto_proveedor: number;
  id_producto: number;
  id_proveedor: number;
  precio_compra: number;
  fecha_actualizacion: string;
}
