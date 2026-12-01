/**
 * Schemas de Zod — inventario. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */
import { entero, fechaNoFutura, requerido } from "@/shared/validations";
import { z } from "zod";

// ---------- Movimiento de inventario (UT-30) ----------
export const movimientoSchema = z.object({
  tipo: z.enum(["entrada", "salida"]),
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  observaciones: z.string().max(500).optional(),
});
export type MovimientoInput = z.infer<typeof movimientoSchema>;

// ---------- Ajuste de inventario (UT-25, UT-35, UT-29) ----------
/**
 * @deprecated Reemplazado por `ajusteEspecialSchema` (UT-35, ajuste
 * multiproducto). El flujo single-product deja de usarse tras la HU
 * UT-35; se elimina en la limpieza posterior (Fase 11 del plan).
 */
export const ajusteSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  stock_fisico: entero("El stock físico"),
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  fecha: fechaNoFutura,
  observaciones: z.string().max(500).optional(),
});
/** @deprecated Usar `AjusteEspecialInput` (UT-35). */
export type AjusteInput = z.infer<typeof ajusteSchema>;

// Catálogos de motivos (se pueden mover a una tabla después)
export const MOTIVOS_MOVIMIENTO = {
  entrada: ["Compra a proveedor", "Devolución de cliente", "Transferencia entre sedes", "Otro"],
  salida: ["Venta", "Consumo interno", "Devolución a proveedor", "Transferencia entre sedes", "Otro"],
} as const;

/**
 * @deprecated El flujo single-product de UT-25/UT-29 se reemplaza por
 * `MOTIVOS_AJUSTE_ESPECIAL` (UT-35). Se conserva para el filtro del
 * historial de ajustes antiguos hasta la limpieza posterior.
 */
export const MOTIVOS_AJUSTE = [
  "Diferencia por conteo físico",
  "Error de registro previo",
  "Producto no registrado",
  "Otra causa",
] as const;

/**
 * Motivos del ajuste especial según el signo de la diferencia (UT-35).
 * Catálogos cerrados y sin "Otros". Deben mantenerse sincronizados con los
 * arrays `v_motivos_sobrante` / `v_motivos_faltante` de la RPC
 * `registrar_ajuste_especial`.
 */
export const MOTIVOS_AJUSTE_SOBRANTE = [
  "Sobrante de Inventario",
  "Devolución de cliente no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
] as const;

export const MOTIVOS_AJUSTE_FALTANTE = [
  "Faltante de Inventario",
  "Consumo Interno / Muestras",
  "Merma no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
] as const;

export type MotivoAjusteEspecial =
  | (typeof MOTIVOS_AJUSTE_SOBRANTE)[number]
  | (typeof MOTIVOS_AJUSTE_FALTANTE)[number];

/**
 * Unión deduplicada de ambos catálogos. La usa el schema base del endpoint
 * (que no conoce el stock teórico) y el filtro del historial, para cubrir
 * también los motivos de ajustes antiguos.
 */
export const MOTIVOS_AJUSTE_ESPECIAL = [
  "Sobrante de Inventario",
  "Devolución de cliente no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
  "Faltante de Inventario",
  "Consumo Interno / Muestras",
  "Merma no registrada",
] as const satisfies readonly MotivoAjusteEspecial[];

/**
 * Catálogo aplicable según el signo de (stock_fisico − stock_teorico).
 * Devuelve `null` cuando no hay diferencia o aún no hay conteo: en esos
 * casos no se exige motivo (la fila se omite del Kardex o está incompleta).
 */
export function motivosAjustePorSigno(
  diferencia: number | null,
): readonly MotivoAjusteEspecial[] | null {
  if (diferencia === null || diferencia === 0) return null;
  return diferencia > 0 ? MOTIVOS_AJUSTE_SOBRANTE : MOTIVOS_AJUSTE_FALTANTE;
}

/** True si el motivo pertenece al catálogo del signo de la diferencia. */
export function esMotivoAjusteValido(
  motivo: string,
  diferencia: number | null,
): boolean {
  const catalogo = motivosAjustePorSigno(diferencia);
  if (!catalogo) return true;
  return (catalogo as readonly string[]).includes(motivo);
}


// ---------------------------------------------------------------------------
// Ajuste especial multiproducto (UT-35)
//
// Modelo de datos:
//   - Una fila por producto afectado.
//   - El stock teórico NO viaja en el payload: el cliente lo usa para
//     calcular el impacto y el backend lo vuelve a leer con FOR UPDATE
//     dentro de la RPC `registrar_ajuste_especial`.
//   - `stock_fisico` es el conteo real que digita el supervisor.
//   - `motivo` es obligatorio en cada fila (CA 4).
//
// Reglas validadas aquí:
//   * CA 3: `stock_fisico >= 0`. Como el stock teórico siempre es >= 0
//     (constraint en la BD), un `stock_fisico` negativo es la única forma
//     de que "la salida supere el stock registrado". El mensaje es el
//     texto exacto del criterio de aceptación.
//   * CA 4: `motivo` debe pertenecer al catálogo formal. El enum y su
//     mensaje cubren los casos `""`, `null`, `undefined` y valores fuera
//     del catálogo.
//   * CA 6: las filas con diferencia 0 son válidas (el backend las omite);
//     el cliente las excluye del resumen de impacto, no del payload.
//   * Sin duplicados de producto en el batch.
// ---------------------------------------------------------------------------

/**
 * Schema de una fila del ajuste especial.
 *
 * El mensaje de `stock_fisico < 0` es literalmente el del CA 3 para que
 * el cliente lo muestre tal cual (validación en línea + al confirmar).
 */
export const ajusteEspecialItemSchema = z.object({
  id_producto: z
    .number({ error: "Selecciona un producto" })
    .int({ error: "Selecciona un producto" })
    .positive({ error: "Selecciona un producto" }),
  stock_fisico: z
    .number({ error: "El stock físico debe ser un número" })
    .int({ error: "El stock físico debe ser un número entero" })
    .min(0, {
      error:
        "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema",
    }),
  motivo: z.enum(MOTIVOS_AJUSTE_ESPECIAL, {
    error:
      "Debe seleccionar un motivo de ajuste válido para cada producto afectado",
  }),
});
export type AjusteEspecialItemInput = z.infer<typeof ajusteEspecialItemSchema>;

/**
 * Payload completo de un ajuste especial (varias filas + observación).
 *
 * El `superRefine` solo cubre lo que el schema de fila no puede: evitar
 * que el mismo producto aparezca dos veces (el backend también lo
 * revalida, pero aquí el error se pinta en la fila exacta).
 */
export const ajusteEspecialSchema = z
  .object({
    items: z
      .array(ajusteEspecialItemSchema)
      .min(1, { error: "Agrega al menos un producto al ajuste" })
      .max(200, { error: "No puedes agregar más de 200 productos en un ajuste" }),
    observacion: z
      .string()
      .trim()
      .max(500, { error: "La observación no puede superar 500 caracteres" })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const vistos = new Set<number>();
    v.items.forEach((item, index) => {
      if (vistos.has(item.id_producto)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "id_producto"],
          message: "No se puede repetir el mismo producto en el ajuste",
        });
      }
      vistos.add(item.id_producto);
    });
  });
export type AjusteEspecialInput = z.infer<typeof ajusteEspecialSchema>;
