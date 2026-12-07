/**
 * Schemas de Zod — usuarios.
 * Se usan en el cliente con React Hook Form y en el servidor (API Routes).
 */
import { z } from "zod";
import { ROLES_USUARIO } from "@/modules/auth/auth.types";
import { requerido } from "@/shared/validations";
import { ROLES_ASIGNABLES } from "./usuarios.types";

export const MOTIVOS_BAJA_USUARIO = [
  "Fin de vínculo laboral",
  "Cambio de puesto o funciones",
  "Cuenta duplicada o de prueba",
  "Inactividad prolongada",
  "Otros",
] as const;

export const usuarioIdSchema = z.uuid({ error: "ID de usuario inválido" });

const nombreSchema = z
  .string()
  .trim()
  .min(2, requerido("El nombre es obligatorio"))
  .max(100, { error: "El nombre no puede superar los 100 caracteres" });

const emailSchema = z
  .string()
  .trim()
  .min(1, requerido("El correo electrónico es obligatorio"))
  .max(150, { error: "El correo no puede superar los 150 caracteres" })
  .refine((v) => z.email().safeParse(v).success, { error: "Ingresa un correo válido" })
  .transform((v) => v.toLowerCase());

export const crearUsuarioSchema = z.object({
  nombre: nombreSchema,
  email: emailSchema,
  rol: z.enum(ROLES_ASIGNABLES, { error: "Selecciona un rol válido" }),
  password: z
    .string()
    .min(6, { error: "La contraseña debe tener al menos 6 caracteres" })
    .max(72, { error: "La contraseña no puede superar los 72 caracteres" })
    .refine((v) => v.trim().length >= 6, {
      error: "La contraseña no puede consistir solo en espacios",
    }),
});
export type CrearUsuarioFormInput = z.input<typeof crearUsuarioSchema>;
export type CrearUsuarioInput = z.infer<typeof crearUsuarioSchema>;

export const actualizarUsuarioSchema = z.object({
  nombre: nombreSchema,
  rol: z.enum(ROLES_USUARIO, { error: "Selecciona un rol válido" }),
  password: z
    .string()
    .max(72, { error: "La contraseña no puede superar los 72 caracteres" })
    .optional()
    .transform((v) => (v === undefined || v === "" ? undefined : v))
    .refine((v) => v === undefined || (v.length >= 6 && v.trim().length >= 6), {
      error: "La nueva contraseña debe tener al menos 6 caracteres",
    }),
});
export type ActualizarUsuarioFormInput = z.input<typeof actualizarUsuarioSchema>;
export type ActualizarUsuarioInput = z.infer<typeof actualizarUsuarioSchema>;

export const estadoUsuarioSchema = z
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
      ctx.addIssue({
        code: "custom",
        path: ["motivo"],
        message: "Indica un motivo de al menos 5 caracteres",
      });
    }
  });
export type EstadoUsuarioInput = z.infer<typeof estadoUsuarioSchema>;