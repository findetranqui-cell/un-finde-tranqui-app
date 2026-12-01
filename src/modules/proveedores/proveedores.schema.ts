/**
 * Schemas de Zod — proveedores. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { requerido } from "@/shared/validations";
import { z } from "zod";

export const MOTIVOS_BAJA_PROVEEDOR = [
  "Proveedor suspendido",
  "Fuera de operación",
  "Conflicto comercial",
  "Error de registro",
  "Otros",
] as const;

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
    .min(11, { error: "El RUC es obligatorio y debe tener 11 dígitos" })
    .max(11, requerido("El RUC no puede pasar de 11 dígitos"))
    .refine((v) => /^\d{11}$/.test(v), { error: "El RUC debe tener 11 dígitos" }),
  direccion: z.string().trim().max(255, requerido("La dirección no puede pasar de 255 caracteres")),
  contacto: z
    .string()
    .trim()
    .min(2, { error: "La persona de contacto es obligatoria" })
    .max(120, requerido("El contacto no puede pasar de 120 caracteres")),
  telefono: z
    .string()
    .trim()
    .min(6, { error: "El teléfono es obligatorio" })
    .max(20, requerido("El teléfono no puede pasar de 20 caracteres"))
    .refine((v) => /^[0-9+()\s-]{6,20}$/.test(v), { error: "Ingresa un teléfono válido" }),
  email: z
    .string()
    .trim()
    .min(1, { error: "El correo electrónico es obligatorio" })
    .max(150, requerido("El correo no puede pasar de 150 caracteres"))
    .refine((v) => z.email().safeParse(v).success, { error: "Ingresa un correo válido" }),
  estado: z.enum(["activo", "inactivo"]),
});
export type ProveedorInput = z.infer<typeof proveedorSchema>;

export const estadoProveedorSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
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
export type EstadoProveedorInput = z.infer<typeof estadoProveedorSchema>;
