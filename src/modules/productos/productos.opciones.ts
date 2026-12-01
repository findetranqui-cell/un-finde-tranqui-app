import { getProductosActivos } from "@/modules/productos/productos.queries";
import type { ProductoOpcion, ProductoOpcionVenta } from "@/modules/inventario/components/producto-select";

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

/** Opciones de venta: los productos activos; el selector filtra el stock en altas. */
export async function getProductoOpcionesVenta(): Promise<ProductoOpcionVenta[]> {
  const productos = await getProductosActivos();
  return productos.map(({ id_producto, nombre, marca, capacidad, stock_actual, stock_minimo, precio_venta, isc_pct }) => ({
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
