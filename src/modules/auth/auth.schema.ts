/**
 * Schemas de Zod — auth. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

// ---------- Login (UT-8) — paso 1: correo y contraseña ----------
export const loginSchema = z.object({
  email: z
    .email({ error: "Ingresa un correo válido" })
    .transform((v) => v.trim().toLowerCase()),
  password: z.string().min(6, { error: "Mínimo 6 caracteres" }).max(72),
});
export type LoginFormInput = z.input<typeof loginSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Login — paso 2: código enviado al correo ----------
/** Largo configurado en Supabase (Email OTP Length). */
export const LARGO_CODIGO = 6;
/** Se aceptan de 6 a 10 dígitos por si cambia la configuración de Supabase. */
export const LARGO_CODIGO_MAX = 10;

export const codigoSchema = z.object({
  codigo: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${LARGO_CODIGO},${LARGO_CODIGO_MAX}}$`), {
      error: "Escribe el código completo que llegó a tu correo",
    }),
});
export type CodigoInput = z.infer<typeof codigoSchema>;

// ---------- Recuperar contraseña ----------
export const recuperarEmailSchema = z.object({
  email: z
    .email({ error: "Ingresa un correo válido" })
    .transform((v) => v.trim().toLowerCase()),
});
export type RecuperarEmailFormInput = z.input<typeof recuperarEmailSchema>;
export type RecuperarEmailInput = z.infer<typeof recuperarEmailSchema>;

export const restablecerPasswordSchema = z
  .object({
    email: z.email().transform((v) => v.trim().toLowerCase()),
    codigo: codigoSchema.shape.codigo,
    password: z
      .string()
      .min(8, { error: "Mínimo 8 caracteres" })
      .max(72, { error: "Máximo 72 caracteres" })
      .refine((v) => v.trim().length >= 8, { error: "La contraseña no puede ser solo espacios" }),
    confirmar: z.string(),
  })
  .refine((v) => v.password === v.confirmar, {
    path: ["confirmar"],
    error: "Las contraseñas no coinciden",
  });
export type RestablecerPasswordFormInput = z.input<typeof restablecerPasswordSchema>;
export type RestablecerPasswordInput = z.infer<typeof restablecerPasswordSchema>;
