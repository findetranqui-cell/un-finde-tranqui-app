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

/** Selector de producto reutilizado por movimientos, mermas y ajustes. */
export const ProductoSelect = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { productos: ProductoOpcion[] }
>(function ProductoSelect({ productos, ...props }, ref) {
  return (
    <Select ref={ref} {...props}>
      <option value={0}>Selecciona un producto…</option>
      {productos.map((p) => (
        <option key={p.id_producto} value={p.id_producto}>
          {p.nombre} · {p.capacidad} (stock: {p.stock_actual})
        </option>
      ))}
    </Select>
  );
});
