/**
 * Schemas de Zod — compras-sugeridas. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { z } from "zod";

// ---------- Sugerencias de compra (UT-247) ----------
//
// Valida los query params del endpoint GET
// /api/compras-sugeridas/sugerencias. `desde` y `hasta` son fechas ISO
// (YYYY-MM-DD). La comparación lexicográfica de strings ISO equivale a la
// comparación cronológica, por lo que no hace falta convertirlas a Date.
// La comprobación de "no futura" usa la fecha en horario del servidor
// (en-CA produce YYYY-MM-DD) para no desviarse por UTC en zonas como Lima.
export const hoyLocalISO = () => new Date().toLocaleDateString("en-CA");

export const periodoQuerySchema = z
  .object({
    desde: z
      .string({ error: "La fecha desde es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha desde debe tener formato YYYY-MM-DD" }),
    hasta: z
      .string({ error: "La fecha hasta es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha hasta debe tener formato YYYY-MM-DD" }),
    id_proveedor: z.coerce
      .number({ error: "id_proveedor debe ser numérico" })
      .int({ error: "id_proveedor debe ser entero" })
      .positive({ error: "id_proveedor debe ser mayor a 0" })
      .optional(),
  })
  .refine((v) => v.desde <= v.hasta, {
    error: "La fecha desde no puede ser mayor que la fecha hasta",
    path: ["desde"],
  })
  .refine((v) => v.hasta <= hoyLocalISO(), {
    error: "La fecha hasta no puede ser futura",
    path: ["hasta"],
  });

export type PeriodoQuery = z.infer<typeof periodoQuerySchema>;
