import { forwardRef } from "react";
import { Select } from "@/components/ui/field";

export interface ProductoOpcion {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_actual: number;
  precio_venta: number;
}

/** Opciones enriquecidas para el formulario de venta. */
export interface ProductoOpcionVenta extends ProductoOpcion {
  marca: string;
  isc_pct: number;
}

/**
 * Selector de producto reutilizado por movimientos, mermas, ajustes y ventas.
 *
 * Por defecto muestra `(stock: N)` dentro del texto de cada opción. Pásale
 * `mostrarStock={false}` cuando el consumidor ya renderiza el stock en una
 * columna aparte (por ejemplo, el formulario de venta).
 *
 * `soloConStock={true}` deshabilita las opciones sin stock — útil cuando el
 * flujo no tiene sentido si no hay existencias (ventas).
 */
export const ProductoSelect = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & {
    productos: ProductoOpcion[];
    soloConStock?: boolean;
    mostrarStock?: boolean;
  }
>(function ProductoSelect(
  { productos, soloConStock = false, mostrarStock = true, ...props },
  ref,
) {
  return (
    <Select ref={ref} {...props}>
      <option value={0}>Selecciona un producto…</option>
      {productos.map((p) => {
        const sinStock = p.stock_actual <= 0;
        const deshabilitar = soloConStock && sinStock;
        const sufijo = mostrarStock
          ? sinStock
            ? " — SIN STOCK"
            : ` (stock: ${p.stock_actual})`
          : "";
        return (
          <option key={p.id_producto} value={p.id_producto} disabled={deshabilitar}>
            {p.nombre} · {p.capacidad}
            {sufijo}
          </option>
        );
      })}
    </Select>
  );
});
