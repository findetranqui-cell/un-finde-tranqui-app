/**
 * Schemas de Zod — compartidos. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

export const requerido = (mensaje: string) => ({ error: mensaje });

export const entero = (campo: string, min = 0) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .int({ error: `${campo} debe ser un número entero` })
    .min(min, { error: min === 0 ? `${campo} no puede ser negativo` : `${campo} debe ser mayor a ${min - 1}` });

export const precio = (campo: string) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .positive({ error: `${campo} debe ser mayor a 0` })
    .multipleOf(0.01, { error: "Máximo 2 decimales" });

export const fechaNoFutura = z
  .string()
  .min(1, requerido("La fecha es obligatoria"))
  .refine((v) => new Date(v).getTime() <= Date.now() + 60_000, {
    error: "La fecha no puede ser futura",
  });
