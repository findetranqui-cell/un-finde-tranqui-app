import { getProductosActivos } from "./data";
import type { ProductoOpcion, ProductoOpcionVenta } from "@/components/inventario/producto-select";

/** Campos mínimos para los formularios que mueven stock. */
export async function getProductoOpciones(): Promise<ProductoOpcion[]> {
  const productos = await getProductosActivos();
  return productos.map(({ id_producto, nombre, capacidad, stock_actual, stock_minimo, precio_venta }) => ({
    id_producto,
    nombre,
    capacidad,
    stock_actual,
    stock_minimo,
    precio_venta,
  }));
}

/** Opciones de venta: solo artículos activos con stock disponible. */
export async function getProductoOpcionesVenta(): Promise<ProductoOpcionVenta[]> {
  const productos = await getProductosActivos();
  return productos
    .filter((producto) => producto.stock_actual > 0)
    .map(({ id_producto, nombre, marca, capacidad, stock_actual, stock_minimo, precio_venta, isc_pct }) => ({
      id_producto,
      nombre,
      marca,
      capacidad,
      stock_actual,
      stock_minimo,
      precio_venta,
      isc_pct: isc_pct ?? 0,
    }));
}
