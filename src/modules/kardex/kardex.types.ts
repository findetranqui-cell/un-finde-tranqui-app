/**
 * Tipos del dominio — kardex, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */

import { type ProductoConCategoria } from "@/modules/productos/productos.types";

export interface FilaKardex {
  id_movimiento: number;
  fecha: string;
  numero_documento: string | null;
  detalle_motivo: string;
  entrada: number;
  salida: number;
  saldo_fisico: number;
  costo_unitario: number;
  saldo_valorizado: number;
}

export interface KardexProducto {
  producto: ProductoConCategoria;
  costo_actual: number;
  valor_inventario: number;
  filas: FilaKardex[];
  total_entrada: number;
  total_salida: number;
}
