/**
 * Notificaciones comunes para los formularios de registro
 * (productos, proveedores, categorías…). Se usan junto con React Hook Form.
 */
import { toast } from "sonner";
import type { FieldErrors, FieldValues, Path, UseFormSetError } from "react-hook-form";

/** Cuenta los campos con error, incluidos los de listas (proveedores.0.precio_compra…). */
function contarErrores(obj: unknown): number {
  if (!obj || typeof obj !== "object") return 0;
  if (typeof (obj as { message?: unknown }).message === "string") return 1;
  return Object.values(obj).reduce<number>((n, v) => n + contarErrores(v), 0);
}

/**
 * Segundo argumento de handleSubmit: se ejecuta cuando la validación del
 * cliente falla. React Hook Form ya enfoca el primer campo con error.
 */
export function avisarCamposPendientes(errors: FieldErrors) {
  const n = contarErrores(errors);
  toast.warning("Completa los campos obligatorios", {
    id: "campos-pendientes", // si el usuario insiste, se reemplaza en vez de apilarse
    description:
      n === 1 ? "Hay 1 campo marcado en rojo por revisar." : `Hay ${n} campos marcados en rojo por revisar.`,
  });
}

/**
 * Pinta en el formulario los errores que devolvió la API
 * (formato { detalles: [{ campo, mensaje }] }). Devuelve true si marcó alguno.
 */
export function marcarErroresDelServidor<T extends FieldValues>(
  detalles: unknown,
  setError: UseFormSetError<T>,
): boolean {
  if (!Array.isArray(detalles)) return false;
  let marcado = false;
  for (const d of detalles) {
    if (d && typeof d.campo === "string" && d.campo && typeof d.mensaje === "string") {
      setError(d.campo as Path<T>, { type: "server", message: d.mensaje }, { shouldFocus: !marcado });
      marcado = true;
    }
  }
  return marcado;
}
