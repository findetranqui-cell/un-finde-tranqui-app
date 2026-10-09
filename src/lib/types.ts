/**
 * Tipos del dominio. Alineados con el esquema PostgreSQL
 * (supabase/migrations/20261007000000_esquema_inventario.sql).
 */

export type EstadoGeneral = "activo" | "inactivo";
export type EstadoDocumento = "activo" | "anulado";
export type RolUsuario = "administrador" | "almacen" | "caja" | "auditor";
export type TipoMovimiento = "entrada" | "salida";
export type TipoDocCliente = "DNI" | "RUC";
export type FormaPago = "efectivo" | "tarjeta" | "yape_plin" | "transferencia";
export type EstadoAlerta = "activa" | "resuelta";

export interface Usuario {
  id_usuario: number;
  nombre: string;
  email: string;
  rol: RolUsuario;
  estado: boolean;
}

export interface Categoria {
  id_categoria: number;
  nombre: string;
  descripcion: string | null;
  estado: boolean;
}

export interface Proveedor {
  id_proveedor: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  estado: boolean;
}

export interface Producto {
  id_producto: number;
  id_categoria: number;
  nombre: string;
  marca: string;
  capacidad: string;
  anada: number;
  descripcion: string | null;
  isc_pct: number;
  precio_venta: number;
  stock_minimo: number;
  estado: boolean;
}

export interface ProductoConCategoria extends Producto {
  categoria: string;
  stock_actual: number;
}

export interface MovimientoInventario {
  id_movimiento: number;
  id_producto: number;
  tipo: TipoMovimiento;
  cantidad: number;
  id_entrada: number | null;
  id_venta: number | null;
  id_movimiento_origen: number | null;
  motivo_especial: string | null;
  motivo: string;
  observaciones: string | null;
  stock_antes: number | null;
  stock_despues: number | null;
  id_usuario: number;
  ip: string | null;
  estacion: string | null;
  fecha: string;
}

export interface Venta {
  id_venta: number;
  id_usuario: number;
  fecha: string;
  serie: string | null;
  correlativo: string | null;
  /** Generado en Postgres: `serie || '-' || correlativo`. Solo lectura. */
  serie_correlativo?: string | null;
  tipo_doc_cliente: TipoDocCliente | null;
  cliente_documento: string | null;
  /** Apellidos y nombres (boleta) o razón social (RUC). */
  cliente_nombre: string | null;
  forma_pago: FormaPago;
  subtotal: number;
  igv: number;
  isc: number;
  total: number;
  observacion: string | null;
  estado: EstadoDocumento;
  motivo_anulacion: string | null;
  fecha_anulacion: string | null;
  id_usuario_anulacion: number | null;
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
  estado: EstadoDocumento;
}

export interface VentaConDetalle extends Venta {
  items: DetalleVenta[];
}

export type NivelStock = "ok" | "bajo" | "critico";
