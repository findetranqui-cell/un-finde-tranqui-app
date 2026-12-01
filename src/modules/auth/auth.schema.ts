/**
 * Schemas de Zod — auth. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

// ---------- Login (UT-8) ----------
export const loginSchema = z.object({
  email: z.email({ error: "Ingresa un correo válido" }),
  password: z.string().min(6, { error: "Mínimo 6 caracteres" }),
});
export type LoginInput = z.infer<typeof loginSchema>;
