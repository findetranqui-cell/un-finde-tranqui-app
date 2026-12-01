/**
 * Schemas de Zod — entradas. Antes estaban en lib/validations.ts.
 * Se usan en el cliente con React Hook Form y también en el servidor.
 */

export const MOTIVOS_ANULACION_ENTRADA = [
  "Compra duplicada",
  "Error de digitación",
  "Devolución al proveedor",
  "Documento incorrecto",
  "Otros",
] as const;
