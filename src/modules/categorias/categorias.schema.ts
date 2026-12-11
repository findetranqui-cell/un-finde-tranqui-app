/**
 * Schemas de Zod — categorias. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { requerido } from "@/shared/validations";
import { z } from "zod";

// ---------- Categoría ----------
export const categoriaSchema = z.object({
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(80),
  descripcion: z
    .string()
    .trim()
    .max(500, { error: "La descripción no puede superar los 500 caracteres" })
    .nullable()
    .optional()
    .transform((v) => (v == null || v === "" ? null : v)),
  estado: z.enum(["activo", "inactivo"]).default("activo"),
});
export type CategoriaFormInput = z.input<typeof categoriaSchema>;
export type CategoriaInput = z.infer<typeof categoriaSchema>;

/**
 * Schema para editar una categoría.
 *
 * Excluye `estado` a propósito: el estado solo cambia por el flujo de
 * baja/reactivación (PATCH /api/categorias/:id), nunca por el PUT de
 * edición. Si el cliente envía `estado` en el PUT, se ignora (no se
 * valida ni se persiste).
 */
export const categoriaUpdateSchema = categoriaSchema.omit({ estado: true });
export type CategoriaUpdateInput = z.infer<typeof categoriaUpdateSchema>;

// ---------------------------------------------------------------------------
// Motivos de baja / anulación (Fase 1)
//
// Cada lista termina en "Otros". Cuando el usuario elige "Otros", se abre
// una caja de texto libre y el valor que se persiste es ese texto (Opción A
// del plan: sin prefijo ni concatenación). Para el resto de opciones se
// persiste el texto de la opción tal cual.
//
// La resolución final se hace en el helper `motivoFinal()` de `shared/utils/index.ts`,
// que el modal compartido usa antes de hacer el fetch al endpoint.
// ---------------------------------------------------------------------------
export const MOTIVOS_BAJA_CATEGORIA = [
  "Categoría duplicada",
  "Categoría obsoleta",
  "Error de creación",
  "Otros",
] as const;

// El schema y tipo de categoría se definen junto a los schemas de productos,
// para que formularios, altas y ediciones compartan exactamente las mismas reglas.
// El motivo es obligatorio solo al dar de baja (estado = "inactivo"), igual
// que en productos y proveedores.
export const estadoCategoriaSchema = z
  .object({
    estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
    motivo: z
      .string()
      .trim()
      .max(255, { error: "El motivo no puede superar 255 caracteres" })
      .optional()
      .transform((v) => v ?? ""),
  })
  .superRefine((v, ctx) => {
    if (v.estado === "inactivo" && v.motivo.length < 5) {
      ctx.addIssue({ code: "custom", path: ["motivo"], message: "Indica un motivo de al menos 5 caracteres" });
    }
  });
export type EstadoCategoriaInput = z.infer<typeof estadoCategoriaSchema>;
