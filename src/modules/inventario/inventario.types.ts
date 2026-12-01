/**
 * Tipos del dominio — inventario, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


export type TipoMovimiento = "entrada" | "salida";
export type EstadoAlerta = "activa" | "resuelta";

export interface MovimientoInventario {
  id_movimiento: number;
  id_producto: number;
  id_usuario: string;
  tipo: TipoMovimiento;
  cantidad: number;
  id_entrada?: number | null;
  id_venta?: number | null;
  fecha: string;
  motivo: string;
  observaciones: string | null;
  /** Costo de compra congelado al momento del movimiento. */
  costo_unitario?: number | null;
}

export interface AjusteInventario {
  id_ajuste: number;
  id_producto: number;
  id_usuario: string;
  stock_anterior: number;
  stock_fisico: number;
  diferencia: number;
  motivo: string;
  fecha: string;
  observaciones: string | null;
}

export interface AlertaStock {
  id_alerta: number;
  id_producto: number;
  estado: EstadoAlerta;
  fecha_generacion: string;
  fecha_resolucion: string | null;
}
