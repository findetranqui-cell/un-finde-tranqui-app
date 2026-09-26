import { getProductosActivos } from "./data";
import type { ProductoOpcion } from "@/components/inventario/producto-select";

/** Solo los campos que necesitan los formularios (no mandar todo al cliente). */
export async function getProductoOpciones(): Promise<ProductoOpcion[]> {
  const productos = await getProductosActivos();
  return productos.map(({ id_producto, nombre, capacidad, stock_actual, precio_venta }) => ({
    id_producto,
    nombre,
    capacidad,
    stock_actual,
    precio_venta,
  }));
}
