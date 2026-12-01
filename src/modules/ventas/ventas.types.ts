/**
 * Tipos del dominio — ventas, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


export type EstadoVenta = "activo" | "anulado";
export type TipoDocCliente = "DNI" | "RUC";
export type FormaPago = "efectivo" | "tarjeta" | "yape_plin" | "transferencia";

export interface Venta {
  id_venta: number;
  id_usuario: string;
  fecha: string;
  fecha_documento?: string;
  serie: string | null;
  correlativo: string | null;
  serie_correlativo?: string | null;
  tipo_doc_cliente: TipoDocCliente | null;
  cliente_documento: string | null;
  cliente_nombre: string | null;
  forma_pago: FormaPago;
  subtotal: number;
  igv: number;
  isc: number;
  total: number;
  observacion: string | null;
  estado: EstadoVenta;
  motivo_anulacion: string | null;
  fecha_anulacion: string | null;
  id_usuario_anulacion: string | null;
  ip_registro: string | null;
  estacion: string | null;
}

export interface DetalleVenta {
  id_detalle_venta: number;
  id_venta: number;
  id_producto: number;
  nombre_producto?: string;
  cantidad: number;
  precio_unitario: number;
  descuento_pct: number;
  subtotal: number;
  estado: EstadoVenta;
}

export interface VentaConDetalle extends Venta {
  items: DetalleVenta[];
}
