/**
 * Schemas de Zod — las reglas de negocio del informe (precios positivos,
 * cantidades enteras, fechas no futuras, motivos obligatorios).
 * Se usan en el cliente con React Hook Form y deben reutilizarse en las
 * Server Actions (app/actions) para validar también en el servidor.
 */
import { z } from "zod";

const requerido = (mensaje: string) => ({ error: mensaje });

const entero = (campo: string, min = 0) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .int({ error: `${campo} debe ser un número entero` })
    .min(min, { error: min === 0 ? `${campo} no puede ser negativo` : `${campo} debe ser mayor a ${min - 1}` });

const precio = (campo: string) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .positive({ error: `${campo} debe ser mayor a 0` })
    .multipleOf(0.01, { error: "Máximo 2 decimales" });

const fechaNoFutura = z
  .string()
  .min(1, requerido("La fecha es obligatoria"))
  .refine((v) => new Date(v).getTime() <= Date.now() + 60_000, {
    error: "La fecha no puede ser futura",
  });

// ---------- Categoría ----------
export const categoriaSchema = z.object({
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(80),
  descripcion: z
    .string()
    .trim()
    .max(500, { error: "La descripción no puede superar los 500 caracteres" })
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  estado: z.enum(["activo", "inactivo"]).default("activo"),
});
export type CategoriaFormInput = z.input<typeof categoriaSchema>;
export type CategoriaInput = z.infer<typeof categoriaSchema>;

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
  proveedores: z.array(productoProveedorSchema),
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
});
export type EstadoProductoInput = z.infer<typeof estadoProductoSchema>;

// ---------- Movimiento de inventario (UT-30) ----------
export const movimientoSchema = z.object({
  tipo: z.enum(["entrada", "salida"]),
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  observaciones: z.string().max(500).optional(),
});
export type MovimientoInput = z.infer<typeof movimientoSchema>;

// ---------- Merma (UT-21, UT-22) ----------
export const mermaSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  costo_unitario: precio("El costo unitario"),
  observaciones: z.string().max(500).optional(),
});
export type MermaInput = z.infer<typeof mermaSchema>;

// ---------- Ajuste de inventario (UT-25, UT-35, UT-29) ----------
export const ajusteSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  stock_fisico: entero("El stock físico"),
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  fecha: fechaNoFutura,
  observaciones: z.string().max(500).optional(),
});
export type AjusteInput = z.infer<typeof ajusteSchema>;

// ---------- Login (UT-8) ----------
export const loginSchema = z.object({
  email: z.email({ error: "Ingresa un correo válido" }),
  password: z.string().min(6, { error: "Mínimo 6 caracteres" }),
});
export type LoginInput = z.infer<typeof loginSchema>;

// Catálogos de motivos (se pueden mover a una tabla después)
export const MOTIVOS_MOVIMIENTO = {
  entrada: ["Compra a proveedor", "Devolución de cliente", "Transferencia entre sedes", "Otro"],
  salida: ["Venta", "Consumo interno", "Devolución a proveedor", "Transferencia entre sedes", "Otro"],
} as const;

export const MOTIVOS_MERMA = [
  "Producto vencido",
  "Botella rota",
  "Derrame",
  "Producto en mal estado",
  "Otro",
] as const;

export const MOTIVOS_AJUSTE = [
  "Diferencia por conteo físico",
  "Error de registro previo",
  "Producto no registrado",
  "Otra causa",
] as const;

// El schema y tipo de categoría se definen junto a los schemas de productos,
// para que formularios, altas y ediciones compartan exactamente las mismas reglas.
export const estadoCategoriaSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
});

// ---------- Proveedor (UT-20, UT-23, UT-26, UT-27, UT-28) ----------
export const proveedorSchema = z.object({
  nombre: z
    .string()
    .trim()
    .min(2, requerido("El nombre es obligatorio"))
    .max(100, requerido("El nombre no puede pasar de 100 caracteres")),
  ruc: z
    .string()
    .trim()
    .max(11, requerido("El RUC no puede pasar de 11 dígitos"))
    .refine((v) => v === "" || /^\d{11}$/.test(v), { error: "El RUC debe tener 11 dígitos" }),
  direccion: z.string().trim().max(255, requerido("La dirección no puede pasar de 255 caracteres")),
  contacto: z.string().trim().max(120, requerido("El contacto no puede pasar de 120 caracteres")),
  telefono: z
    .string()
    .trim()
    .max(20, requerido("El teléfono no puede pasar de 20 caracteres"))
    .refine((v) => v === "" || /^[0-9+()\s-]{6,20}$/.test(v), { error: "Ingresa un teléfono válido" }),
  email: z
    .string()
    .trim()
    .max(150, requerido("El correo no puede pasar de 150 caracteres"))
    .refine((v) => v === "" || z.email().safeParse(v).success, { error: "Ingresa un correo válido" }),
  estado: z.enum(["activo", "inactivo"]),
});
export type ProveedorInput = z.infer<typeof proveedorSchema>;

export const estadoProveedorSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
});
