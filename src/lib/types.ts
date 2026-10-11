/**
 * Tipos del dominio, basados en el diagrama entidad-relación del informe AV1.
 * Cuando se conecte Supabase, estos tipos se pueden reemplazar por los
 * generados con: npx supabase gen types typescript --project-id <id>
 */

export type EstadoGeneral = "activo" | "inactivo";
export type RolUsuario = "administrador" | "inventariado" | "dueno";
export type TipoMovimiento = "entrada" | "salida";
export type EstadoAlerta = "activa" | "resuelta";
export type TipoDocumentoEntrada = "factura" | "boleta" | "guia" | "otro";
export type EstadoEntrada = "registrada" | "anulada";

export interface Usuario {
  id_usuario: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  estado: EstadoGeneral;
}

export interface Categoria {
  id_categoria: number;
  nombre: string;
  descripcion: string | null;
  estado: EstadoGeneral;
}

export interface Proveedor {
  id_proveedor: number;
  nombre: string;
  ruc: string | null;
  direccion: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  estado: EstadoGeneral;
}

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
  estado: EstadoGeneral;
}

/** Producto con el nombre de su categoría (lo que devolvería un JOIN). */
export interface ProductoConCategoria extends Producto {
  categoria: string;
}

export interface ProductoProveedor {
  id_producto_proveedor: number;
  id_producto: number;
  id_proveedor: number;
  precio_compra: number;
  fecha_actualizacion: string;
}

export interface MovimientoInventario {
  id_movimiento: number;
  id_producto: number;
  id_usuario: string;
  tipo: TipoMovimiento;
  cantidad: number;
  fecha: string;
  motivo: string;
  observaciones: string | null;
}

export interface Merma {
  id_merma: number;
  id_producto: number;
  id_usuario: string;
  cantidad: number;
  motivo: string;
  fecha: string;
  costo_unitario: number;
  observaciones: string | null;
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

export interface DetalleEntrada {
  id_detalle: number;
  id_entrada: number;
  id_producto: number;
  cantidad: number;
  precio_compra: number;
  subtotal: number;
  producto?: { nombre: string; marca?: string } | null;
}

export interface Entrada {
  id_entrada: number;
  id_proveedor: number;
  id_usuario: string;
  tipo_documento: TipoDocumentoEntrada;
  serie: string | null;
  numero: string | null;
  fecha_documento: string;
  subtotal: number;
  igv: number;
  total: number;
  estado: EstadoEntrada;
  observacion: string | null;
  motivo_anulacion: string | null;
  created_at: string;
  proveedor?: { nombre: string } | null;
  detalle_entrada?: DetalleEntrada[];
}

/** Nivel de stock calculado a partir de stock_actual vs stock_minimo. */
export type NivelStock = "ok" | "bajo" | "critico";
