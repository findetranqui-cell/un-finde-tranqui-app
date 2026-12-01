/**
 * Schemas de Zod — dashboard. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { hoyLocalISO } from "@/modules/compras-sugeridas/compras-sugeridas.schema";
import { z } from "zod";

// ---------- Dashboard · productos más vendidos (UT-247) ----------
//
// El endpoint GET /api/dashboard/productos-mas-vendidos recibe desde, hasta y
// un límite opcional (1..50) para el top N. Reutiliza las mismas reglas de
// fechas que el generador para que el rango del card y el del generador sean
// siempre consistentes.
export const dashboardQuerySchema = z
  .object({
    desde: z
      .string({ error: "La fecha desde es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha desde debe tener formato YYYY-MM-DD" }),
    hasta: z
      .string({ error: "La fecha hasta es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha hasta debe tener formato YYYY-MM-DD" }),
    limite: z.coerce
      .number({ error: "limite debe ser numérico" })
      .int({ error: "limite debe ser entero" })
      .min(1, { error: "limite debe ser mayor o igual a 1" })
      .max(50, { error: "limite no puede superar 50" })
      .default(10),
  })
  .refine((v) => v.desde <= v.hasta, {
    error: "La fecha desde no puede ser mayor que la fecha hasta",
    path: ["desde"],
  })
  .refine((v) => v.hasta <= hoyLocalISO(), {
    error: "La fecha hasta no puede ser futura",
    path: ["hasta"],
  });

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
