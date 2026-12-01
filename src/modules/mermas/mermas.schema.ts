/**
 * Schemas de Zod — mermas. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

// ---------- Registrar merma (documento con varios productos) ----------
export const MOTIVOS_MERMA = ["Dañado", "Vencido", "Robo", "Merma Desconocida"] as const;
export const MENSAJE_MERMA_STOCK = "No se puede mermar una cantidad mayor al stock registrado en el sistema";
export const MENSAJE_MERMA_MOTIVO = "Debe seleccionar un motivo para proceder con la merma";
export const MENSAJE_MERMA_SOLO_SALIDAS = "Solo se permiten salidas: el ajuste debe ser negativo";

/** Una línea de la grilla. `cantidad` son las unidades perdidas (el ajuste en positivo). */
export const lineaMermaSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: z
    .number({ error: "La cantidad debe ser un número" })
    .int({ error: "La cantidad debe ser un número entero" })
    .min(0, { error: MENSAJE_MERMA_SOLO_SALIDAS }),
  motivo: z.string().trim(),
});

export const mermaSchema = z
  .object({
    items: z.array(lineaMermaSchema).max(200, { error: "Máximo 200 productos por merma" }),
    observaciones: z.string().trim().max(500, { error: "Máximo 500 caracteres" }).optional(),
  })
  .superRefine((v, ctx) => {
    const vistos = new Set<number>();
    v.items.forEach((item, i) => {
      if (vistos.has(item.id_producto)) {
        ctx.addIssue({ code: "custom", path: ["items", i, "id_producto"], message: "No se puede repetir el mismo producto" });
      }
      vistos.add(item.id_producto);
      if (item.cantidad > 0 && !(MOTIVOS_MERMA as readonly string[]).includes(item.motivo)) {
        ctx.addIssue({ code: "custom", path: ["items", i, "motivo"], message: MENSAJE_MERMA_MOTIVO });
      }
    });
    if (!v.items.some((item) => item.cantidad > 0)) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "Agrega al menos un producto con unidades a mermar" });
    }
  })
  // Las filas con ajuste 0 no generan líneas en el Kardex.
  .transform((v) => ({ ...v, items: v.items.filter((item) => item.cantidad > 0) }));
export type MermaInput = z.input<typeof mermaSchema>;
