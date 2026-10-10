/**
 * Schemas de Zod — reglas de negocio compartidas cliente/servidor.
 *
 * Sobre los campos del cliente en `ventaSchema`:
 * El formulario puede emitir el valor en tres estados distintos:
 *   1. String válido           → "70123456"
 *   2. String vacío del select → ""   (cuando se elige "Cliente Vario")
 *   3. `null` desde la BD      → null (al editar una venta existente)
 *
 * Por eso se usa `z.union([z.string()..., z.null(), z.literal("")])`
 * en lugar de `.nullish()`: la unión hace explícito el contrato de tipos
 * y evita depender de cómo Zod 4 implementa la cadena `optional().nullable()`.
 * El `.transform()` normaliza los vacíos a `null` para que la RPC reciba
 * siempre un valor consistente.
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

/** String opcional: acepta "", null o undefined y los normaliza a null. */
const stringOpcional = (max: number, mensajeMax?: string) =>
  z
    .union([z.string().trim().max(max, { error: mensajeMax ?? `Máximo ${max} caracteres` }), z.null(), z.literal("")])
    .transform((v) => (v === "" || v === null ? null : v));

// ---------- RUC peruano (Módulo 11) ----------

/**
 * Pesos fijos del algoritmo Módulo 11 de SUNAT, aplicados de izquierda a
 * derecha a los 10 primeros dígitos del RUC.
 */
const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** Prefijos válidos de RUC según SUNAT. */
const PREFIJOS_RUC_VALIDOS = ["10", "15", "20"] as const;

/**
 * Valida un RUC peruano con el algoritmo Módulo 11, sin consumir APIs
 * externas. Devuelve `null` si es válido, o un mensaje de error listo
 * para mostrar al usuario.
 *
 * Reglas:
 *   1. Exactamente 11 dígitos numéricos.
 *   2. Prefijo (2 primeros dígitos) en {10, 15, 20}.
 *   3. Dígito verificador (11.º) coincide con el calculado.
 *
 * Casos especiales del cálculo:
 *   * Si 11 - (suma % 11) = 10 → dígito verificador es 0.
 *   * Si 11 - (suma % 11) = 11 → dígito verificador es 1.
 *
 * Ejemplos verificados:
 *   20131312955 → 94 % 11 = 6; 11-6 = 5  → válido.
 *   20100070970 → 89 % 11 = 1; 11-1 = 10 → 0 → válido.
 */
export function validarRucPeruano(ruc: string): string | null {
  if (!/^\d{11}$/.test(ruc)) return "El RUC debe tener 11 dígitos";

  if (!PREFIJOS_RUC_VALIDOS.includes(ruc.slice(0, 2) as (typeof PREFIJOS_RUC_VALIDOS)[number])) {
    return "El RUC debe empezar con 10, 15 o 20";
  }

  let suma = 0;
  for (let i = 0; i < 10; i++) {
    suma += Number(ruc[i]) * PESOS_RUC[i];
  }

  const resta = 11 - (suma % 11);
  const digitoEsperado = resta === 10 ? 0 : resta === 11 ? 1 : resta;

  if (Number(ruc[10]) !== digitoEsperado) {
    return "El dígito verificador del RUC no es válido";
  }
  return null;
}

// ---------- Categoría ----------
export const categoriaSchema = z.object({
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(80),
  descripcion: stringOpcional(500, "La descripción no puede superar los 500 caracteres"),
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

/**
 * Reglas SUNAT (Art. 8, Num. 3.10 del RCP):
 *   * Boleta ≤ S/ 700: no requiere identificación ("Cliente Vario").
 *   * Boleta > S/ 700: requiere DNI + apellidos y nombres completos.
 *   * RUC: siempre requiere razón social.
 *
 * Este schema NO conoce el stock disponible (vive en la BD). Para la
 * validación de stock, usar `crearVentaSchema(productos)` desde el
 * formulario. Este `ventaSchema` es el que consume el backend.
 */
export const ventaSchema = z
  .object({
    tipo_doc_cliente: z
      .union([z.enum(["DNI", "RUC"]), z.literal(""), z.null()])
      .transform((v) => (v === "" || v === null ? null : v)),
    cliente_documento: stringOpcional(20),
    cliente_nombre: stringOpcional(200),
    forma_pago: z.enum(["efectivo", "tarjeta", "yape_plin", "transferencia"]),
    observacion: z
      .union([z.string().trim().max(255), z.null(), z.literal("")])
      .transform((v) => (v === "" || v === null ? "" : v)),
    items: z.array(ventaDetalleSchema).min(1, { error: "Agrega al menos un producto" }),
  })
  .superRefine((v, ctx) => {
    if (v.tipo_doc_cliente === "DNI" && v.cliente_documento && !/^\d{8}$/.test(v.cliente_documento)) {
      ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: "El DNI debe tener 8 dígitos" });
    }
    if (v.tipo_doc_cliente === "RUC" && v.cliente_documento) {
      const errorRuc = validarRucPeruano(v.cliente_documento);
      if (errorRuc) {
        ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: errorRuc });
      }
    }
    if (v.cliente_documento && !v.tipo_doc_cliente) {
      ctx.addIssue({ code: "custom", path: ["tipo_doc_cliente"], message: "Selecciona DNI o RUC" });
    }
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

/** Mínima forma que necesita el schema de venta para validar stock. */
export interface ProductoParaStock {
  id_producto: number;
  nombre?: string;
  stock_actual: number;
}

/**
 * Factory del schema de venta para el formulario: añade al schema base una
 * validación de stock por línea.
 *
 * IMPORTANTE: esta validación tiene que estar en el SCHEMA (no en `validate`
 * de `register`) porque cuando `useForm` tiene un `resolver`, los validadores
 * a nivel de campo se ignoran durante `handleSubmit`. Es un comportamiento
 * documentado de React Hook Form.
 *
 * La comprobación también es coherente con el trigger de `movimiento_inventario`
 * (que sigue siendo la barrera definitiva contra condiciones de carrera).
 *
 * No detecta el caso de varias líneas del mismo producto cuya suma supere el
 * stock: para eso, el trigger de la BD es la autoridad final.
 */
export function crearVentaSchema(productos: ProductoParaStock[]) {
  return ventaSchema.superRefine((v, ctx) => {
    v.items.forEach((it, i) => {
      const prod = productos.find((p) => p.id_producto === Number(it.id_producto));
      if (!prod) return;
      if (it.cantidad > prod.stock_actual) {
        const nombre = prod.nombre ? ` de "${prod.nombre}"` : "";
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "cantidad"],
          message: `Solo hay ${prod.stock_actual} ${prod.stock_actual === 1 ? "unidad" : "unidades"}${nombre} en stock`,
        });
      }
    });
  });
}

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
