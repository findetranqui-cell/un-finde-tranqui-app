import { getProductosActivos } from "./data";
import type { ProductoOpcion, ProductoOpcionVenta } from "@/components/inventario/producto-select";

/** Solo los campos que necesitan los formularios de movimiento (no mandar todo al cliente). */
export async function getProductoOpciones(): Promise<ProductoOpcion[]> {
  const productos = await getProductosActivos();
  return productos.map(({ id_producto, nombre, capacidad, stock_actual, precio_venta }) => ({
    id_producto, nombre, capacidad, stock_actual, precio_venta,
  }));
}

/** Opciones enriquecidas para el formulario de venta (incluye isc_pct). */
export async function getProductoOpcionesVenta(): Promise<ProductoOpcionVenta[]> {
  const productos = await getProductosActivos();
  return productos
    .filter((p) => p.stock_actual > 0)         // ← NUEVO
    .map(({ id_producto, nombre, marca, capacidad, stock_actual, precio_venta, isc_pct }) => ({
      id_producto, nombre, marca, capacidad, stock_actual, precio_venta, isc_pct,
    }));
}