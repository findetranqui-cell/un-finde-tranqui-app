import { z } from "zod";

const importe = (campo: string) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .positive({ error: `${campo} debe ser mayor a 0` })
    .multipleOf(0.01, { error: `${campo} admite máximo 2 decimales` });

const cantidad = z
  .number({ error: "La cantidad debe ser un número" })
  .int({ error: "La cantidad debe ser un número entero" })
  .positive({ error: "La cantidad debe ser mayor a 0" });

const fechaDocumento = z
  .string()
  .min(1, { error: "La fecha del documento es obligatoria" })
  .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v), { error: "La fecha del documento no es válida" })
  .refine((v) => v <= new Date().toISOString().slice(0, 10), { error: "La fecha del documento no puede ser futura" });

export const detalleEntradaSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad,
  precio_compra: importe("El precio de compra"),
});

export const entradaSchema = z
  .object({
    id_proveedor: z.number({ error: "Selecciona un proveedor" }).int().positive({ error: "Selecciona un proveedor" }),
    tipo_documento: z.enum(["factura", "boleta", "guia", "otro"], { error: "Selecciona un tipo de documento" }),
    serie: z.string().trim().max(20, { error: "La serie no puede superar 20 caracteres" }).optional(),
    // Se conserva en el contrato por compatibilidad, pero el número lo genera
    // la RPC según la fecha, tipo y serie. El cliente nunca debe elegirlo.
    numero: z.string().trim().max(30, { error: "El número no puede superar 30 caracteres" }).optional(),
    fecha_documento: fechaDocumento,
    igv: z.number({ error: "El IGV debe ser un número" }).min(0, { error: "El IGV no puede ser negativo" }).multipleOf(0.01, { error: "El IGV admite máximo 2 decimales" }),
    observacion: z.string().trim().max(500, { error: "La observación no puede superar 500 caracteres" }).optional(),
    items: z.array(detalleEntradaSchema).min(1, { error: "Agrega al menos un producto" }).max(100, { error: "No puedes agregar más de 100 líneas" }),
  })
  .superRefine((entrada, ctx) => {
    const ids = new Set<number>();
    entrada.items.forEach((item, index) => {
      if (ids.has(item.id_producto)) {
        ctx.addIssue({ code: "custom", path: ["items", index, "id_producto"], message: "No repitas el mismo producto en la compra" });
      }
      ids.add(item.id_producto);
    });
    const tieneNumero = Boolean(entrada.numero);
    if (tieneNumero) {
      ctx.addIssue({ code: "custom", path: ["numero"], message: "El número se genera automáticamente al registrar la compra" });
    }
  });

export type EntradaInput = z.infer<typeof entradaSchema>;
