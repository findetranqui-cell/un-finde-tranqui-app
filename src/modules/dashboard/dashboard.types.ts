/**
 * Tipos del dominio — dashboard, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


/**
 * Fila del ranking de productos más vendidos en el dashboard. No incluye la
 * cantidad sugerida (eso lo calcula el generador); aquí solo interesa mostrar
 * el ranking y destacar los productos que necesitan reposición.
 */
export interface ProductoMasVendido {
  id_producto: number;
  nombre: string;
  marca: string;
  capacidad: string;
  cantidad_vendida: number;
  stock_actual: number;
  stock_minimo: number;
  precio_venta: number;
}
