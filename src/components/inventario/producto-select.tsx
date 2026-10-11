import { forwardRef } from "react";
import { Select } from "@/components/ui/field";

export interface ProductoOpcion {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_actual: number;
  stock_minimo?: number;
  precio_venta: number;
}

export interface ProductoOpcionVenta extends ProductoOpcion {
  marca?: string;
  isc_pct?: number;
}

/** Selector de producto reutilizado por movimientos, mermas y ajustes. */
export const ProductoSelect = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & {
    productos: ProductoOpcion[];
    soloConStock?: boolean;
    /** Permite conservar en edición las líneas seleccionadas aunque hayan quedado en cero. */
    incluirSinStock?: number[];
    mostrarStock?: boolean;
  }
>(function ProductoSelect({ productos, soloConStock = false, incluirSinStock = [], mostrarStock = true, ...props }, ref) {
  const opciones = soloConStock
    ? productos.filter((p) => p.stock_actual > 0 || incluirSinStock.includes(p.id_producto))
    : productos;
  return (
    <Select ref={ref} {...props}>
      <option value={0}>Selecciona un producto…</option>
      {opciones.map((p) => (
        <option key={p.id_producto} value={p.id_producto}>
          {p.nombre} · {p.capacidad}{mostrarStock ? ` (stock: ${p.stock_actual})` : ""}
        </option>
      ))}
    </Select>
  );
});
