/**
 * Schemas de Zod — ventas. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

// ---------- Ventas ----------

const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullable().optional().transform((v) => v ?? "");

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** Valida el dígito verificador y los prefijos admitidos para un RUC peruano. */
export function validarRucPeruano(ruc: string): string | null {
  if (!/^\d{11}$/.test(ruc)) return "El RUC debe tener 11 dígitos";
  if (!["10", "15", "20"].includes(ruc.slice(0, 2))) return "El RUC debe empezar con 10, 15 o 20";
  const suma = PESOS_RUC.reduce((total, peso, i) => total + Number(ruc[i]) * peso, 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return Number(ruc[10]) === verificador ? null : "El dígito verificador del RUC no es válido";
}

export const ventaDetalleSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: z.number({ error: "Cantidad requerida" }).int().positive({ error: "Cantidad mayor a 0" }),
  precio_unitario: z.number({ error: "Precio requerido" }).nonnegative({ error: "Precio no negativo" }),
  descuento_pct: z.number().min(0).max(100).default(0),
});

export const ventaSchema = z.object({
  // Algunas versiones del formulario enviaban el texto visible de la opción
  // en lugar de su valor vacío. Se acepta como alias y se normaliza a null,
  // que es la representación que usa la BD para un cliente no identificado;
  // también se acepta null cuando el formulario ya hizo esa normalización.
  tipo_doc_cliente: z
    .enum(["DNI", "RUC", "", "Cliente Vario"])
    .nullable()
    .default("")
    .transform((v) => (v === "DNI" || v === "RUC" ? v : null)),
  cliente_documento: textoOpcional(20),
  cliente_nombre: textoOpcional(200),
  forma_pago: z.enum(["efectivo", "tarjeta", "yape_plin", "transferencia"]),
  observacion: z.string().trim().max(255).optional().transform((v) => v ?? ""),
  items: z.array(ventaDetalleSchema).min(1, { error: "Agrega al menos un producto" }),
}).superRefine((v, ctx) => {
  const tipo = v.tipo_doc_cliente;
  if (tipo === "DNI" && v.cliente_documento && !/^\d{8}$/.test(v.cliente_documento)) {
    ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: "El DNI debe tener 8 dígitos" });
  }
  if (tipo === "RUC" && v.cliente_documento) {
    const errorRuc = validarRucPeruano(v.cliente_documento);
    if (errorRuc) ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: errorRuc });
  }
  if (v.cliente_documento && !tipo) {
    ctx.addIssue({ code: "custom", path: ["tipo_doc_cliente"], message: "Selecciona DNI o RUC" });
  }
  if (v.cliente_documento && !v.cliente_nombre) {
    ctx.addIssue({ code: "custom", path: ["cliente_nombre"], message: "Obligatorio cuando consignas un documento" });
  }
});
export type VentaInput = z.infer<typeof ventaSchema>;
export type VentaFormInput = z.input<typeof ventaSchema>;

export interface ProductoParaStock {
  id_producto: number;
  nombre?: string;
  stock_actual: number;
}

export function crearVentaSchema(productos: ProductoParaStock[], validarStock = true) {
  return ventaSchema.superRefine((v, ctx) => {
    if (!validarStock) return;
    v.items.forEach((item, index) => {
      const producto = productos.find((p) => p.id_producto === Number(item.id_producto));
      if (producto && item.cantidad > producto.stock_actual) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "cantidad"],
          message: `Solo hay ${producto.stock_actual} ${producto.stock_actual === 1 ? "unidad" : "unidades"}${producto.nombre ? ` de "${producto.nombre}"` : ""} en stock`,
        });
      }
    });
  });
}

export const anularVentaSchema = z.object({
  motivo: z.string().trim().min(5, { error: "El motivo debe tener al menos 5 caracteres" }).max(255),
});
export type AnularVentaInput = z.infer<typeof anularVentaSchema>;

export const MOTIVOS_ANULACION_VENTA = [
  "Devolución del cliente",
  "Venta duplicada",
  "Error de digitación",
  "Producto no disponible",
  "Otros",
] as const;
