/**
 * Tipos del dominio — entradas, según el diagrama entidad-relación.
 * Antes estaban en lib/types.ts.
 */


export type TipoDocumentoEntrada = "factura" | "boleta" | "guia" | "otro";
export type EstadoEntrada = "registrada" | "anulada";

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
