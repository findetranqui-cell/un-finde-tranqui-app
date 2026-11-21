/**
 * Tipos del dominio, basados en el diagrama entidad-relación del informe AV1.
 * Cuando se conecte Supabase, estos tipos se pueden reemplazar por los
 * generados con: npx supabase gen types typescript --project-id <id>
 */

export type EstadoGeneral = "activo" | "inactivo";
export type TipoRegistroLimpieza = "producto" | "proveedor";

/** Registro inactivo que ya superó el plazo de retención configurado. */
export interface CandidatoLimpieza {
  tipo: TipoRegistroLimpieza;
  id_registro: number;
  nombre: string;
  detalle: string | null;
  fecha_baja: string;
  dias_inactivo: number;
  motivo: string | null;
}
export type RolUsuario = "administrador" | "inventariado" | "dueno";
export type TipoMovimiento = "entrada" | "salida";
export type EstadoAlerta = "activa" | "resuelta";
export type TipoDocumentoEntrada = "factura" | "boleta" | "guia" | "otro";
export type EstadoEntrada = "registrada" | "anulada";
export type EstadoVenta = "activo" | "anulado";
export type TipoDocCliente = "DNI" | "RUC";
export type FormaPago = "efectivo" | "tarjeta" | "yape_plin" | "transferencia";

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
  producto_nombre?: string | null;
  producto_marca?: string | null;
  producto_capacidad?: string | null;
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

/** Nivel de stock calculado a partir de stock_actual vs stock_minimo. */
export type NivelStock = "ok" | "bajo" | "critico";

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
