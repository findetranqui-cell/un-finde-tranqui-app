/**
 * Schemas de Zod — reglas de negocio compartidas cliente/servidor.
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

// ---------- Producto ----------
export const productoProveedorSchema = z.object({
  id_proveedor: z.number({ error: "Selecciona un proveedor" }).int().positive({ error: "Selecciona un proveedor" }),
  precio_compra: precio("El precio de compra"),
});

export const productoSchema = z.object({
  id_categoria: z.number({ error: "Selecciona una categoría" }).int().positive({ error: "Selecciona una categoría" }),
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(150),
  marca: z.string().trim().min(1, requerido("La marca es obligatoria")).max(80),
  capacidad: z.string().trim().min(1, requerido("La capacidad es obligatoria")).max(20),
  anada: entero("La añada", 1900).max(new Date().getFullYear(), { error: "La añada no puede ser futura" }),
  isc_pct: z.number().min(0).max(100).default(0),
  estado: z.enum(["activo", "inactivo"]),
  stock_actual: entero("El stock actual"),
  stock_minimo: entero("El stock mínimo"),
  precio_venta: precio("El precio de venta"),
  proveedores: z.array(productoProveedorSchema),
});
export type ProductoInput = z.infer<typeof productoSchema>;

export const estadoProductoSchema = z.object({
  estado: z.enum(["activo", "inactivo"]),
});
export type EstadoProductoInput = z.infer<typeof estadoProductoSchema>;

// ---------- Movimiento ----------
export const movimientoSchema = z.object({
  tipo: z.enum(["entrada", "salida"]),
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  observaciones: z.string().max(500).optional(),
});
export type MovimientoInput = z.infer<typeof movimientoSchema>;

// ---------- Merma ----------
export const mermaSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  costo_unitario: precio("El costo unitario"),
  observaciones: z.string().max(500).optional(),
});
export type MermaInput = z.infer<typeof mermaSchema>;

// ---------- Ajuste ----------
export const ajusteSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  stock_fisico: entero("El stock físico"),
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  fecha: fechaNoFutura,
  observaciones: z.string().max(500).optional(),
});
export type AjusteInput = z.infer<typeof ajusteSchema>;

// ---------- Login ----------
export const loginSchema = z.object({
  email: z.email({ error: "Ingresa un correo válido" }),
  password: z.string().min(6, { error: "Mínimo 6 caracteres" }),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Venta ----------
export const ventaDetalleSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: z.number({ error: "Cantidad requerida" }).int().positive({ error: "Cantidad mayor a 0" }),
  precio_unitario: z.number({ error: "Precio requerido" }).nonnegative({ error: "Precio no negativo" }),
  descuento_pct: z.number().min(0).max(100).default(0),
});

export const ventaSchema = z
  .object({
    tipo_doc_cliente: z
      .union([z.enum(["DNI", "RUC"]), z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? null : v)),
    cliente_documento: z
      .string()
      .trim()
      .max(20)
      .optional()
      .transform((v) => (v === undefined || v === "" ? null : v)),
    cliente_nombre: z
      .string()
      .trim()
      .max(200, { error: "Máximo 200 caracteres" })
      .optional()
      .transform((v) => (v === undefined || v === "" ? null : v)),
    forma_pago: z.enum(["efectivo", "tarjeta", "yape_plin", "transferencia"]),
    observacion: z.string().trim().max(255).optional().or(z.literal("")),
    items: z.array(ventaDetalleSchema).min(1, { error: "Agrega al menos un producto" }),
  })
  .superRefine((v, ctx) => {
    if (v.tipo_doc_cliente === "DNI" && v.cliente_documento && !/^\d{8}$/.test(v.cliente_documento)) {
      ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: "El DNI debe tener 8 dígitos" });
    }
    if (v.tipo_doc_cliente === "RUC" && v.cliente_documento && !/^\d{11}$/.test(v.cliente_documento)) {
      ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: "El RUC debe tener 11 dígitos" });
    }
    if (v.cliente_documento && !v.tipo_doc_cliente) {
      ctx.addIssue({ code: "custom", path: ["tipo_doc_cliente"], message: "Selecciona DNI o RUC" });
    }
    // Si hay documento, debe haber nombre/razón social (SUNAT art. 4.7)
    if (v.cliente_documento && !v.cliente_nombre) {
      ctx.addIssue({
        code: "custom",
        path: ["cliente_nombre"],
        message: "Obligatorio cuando consignas un documento (SUNAT)",
      });
    }
  });
export type VentaInput = z.infer<typeof ventaSchema>;
export type VentaFormInput = z.input<typeof ventaSchema>;

export const anularVentaSchema = z.object({
  motivo: z.string().trim().min(5, { error: "El motivo debe tener al menos 5 caracteres" }).max(255),
});
export type AnularVentaInput = z.infer<typeof anularVentaSchema>;

// Catálogos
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

export const estadoCategoriaSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
});

// ---------- Proveedor ----------
export const proveedorSchema = z.object({
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(100),
  contacto: z.string().trim().max(120),
  telefono: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || /^[0-9+()\s-]{6,20}$/.test(v), { error: "Ingresa un teléfono válido" }),
  email: z
    .string()
    .trim()
    .max(150)
    .refine((v) => v === "" || z.email().safeParse(v).success, { error: "Ingresa un correo válido" }),
  estado: z.enum(["activo", "inactivo"]),
});
export type ProveedorInput = z.infer<typeof proveedorSchema>;

export const estadoProveedorSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
});
