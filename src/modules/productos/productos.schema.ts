/**
 * Schemas de Zod — productos. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { entero, precio, requerido } from "@/shared/validations";
import { z } from "zod";

// ---------- Producto (UT-14, UT-18, UT-19, UT-27, UT-28) ----------
export const productoProveedorSchema = z.object({
  id_proveedor: z.number({ error: "Selecciona un proveedor" }).int().positive({ error: "Selecciona un proveedor" }),
  precio_compra: precio("El precio de compra"),
});

export const productoSchema = z.object({
  id_categoria: z.number({ error: "Selecciona una categoría" }).int().positive({ error: "Selecciona una categoría" }),
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(150),
  marca: z.string().trim().min(1, requerido("La marca es obligatoria")).max(80),
  capacidad: z.string().trim().min(1, requerido("La capacidad es obligatoria")).max(20),
  anada: entero("La añada", 1900).max(new Date().getFullYear(), {
    error: "La añada no puede ser futura",
  }),
  estado: z.enum(["activo", "inactivo"]),
  stock_actual: entero("El stock actual"),
  stock_minimo: entero("El stock mínimo"),
  precio_venta: precio("El precio de venta"),
  proveedores: z.array(productoProveedorSchema).superRefine((lista, ctx) => {
    // Evita el error de BD unique (id_producto, id_proveedor)
    const vistos = new Set<number>();
    lista.forEach((p, i) => {
      if (p.id_proveedor > 0 && vistos.has(p.id_proveedor)) {
        ctx.addIssue({ code: "custom", path: [i, "id_proveedor"], message: "Este proveedor ya está asociado" });
      }
      vistos.add(p.id_proveedor);
    });
  }),
});
export type ProductoInput = z.infer<typeof productoSchema>;

/**
 * Alta rápida desde una compra: el artículo nace con precio de venta cero y
 * se vincula al proveedor únicamente cuando se confirma la entrada.
 */
export const productoEntradaSchema = productoSchema.extend({
  precio_venta: z
    .number({ error: "El precio de venta debe ser un número" })
    .nonnegative({ error: "El precio de venta no puede ser negativo" })
    .multipleOf(0.01, { error: "Máximo 2 decimales" }),
});
export type ProductoEntradaInput = z.infer<typeof productoEntradaSchema>;

/** UT-71: el estado se cambia sin modificar los demás campos del producto. */
export const estadoProductoSchema = z.object({
  estado: z.enum(["activo", "inactivo"]),
  motivo: z
    .string()
    .trim()
    .max(255, { error: "El motivo no puede superar 255 caracteres" })
    .optional()
    .transform((v) => v ?? ""),
}).superRefine((v, ctx) => {
  if (v.estado === "inactivo" && v.motivo.length < 5) {
    ctx.addIssue({ code: "custom", path: ["motivo"], message: "Indica un motivo de al menos 5 caracteres" });
  }
});
export type EstadoProductoInput = z.infer<typeof estadoProductoSchema>;

/** UT-357: eliminación lógica definitiva desde la interfaz de productos. */
export const eliminarProductoSchema = z.object({
  motivo: z
    .string({ error: "Indica el motivo por el que se elimina el producto" })
    .trim()
    .min(5, { error: "Indica un motivo de al menos 5 caracteres" })
    .max(255, { error: "El motivo no puede superar 255 caracteres" }),
});
export type EliminarProductoInput = z.infer<typeof eliminarProductoSchema>;

export const MOTIVOS_BAJA_PRODUCTO = [
  "Producto descontinuado",
  "Dañado",
  "Fuera de catálogo",
  "Error de registro",
  "Otros",
] as const;
