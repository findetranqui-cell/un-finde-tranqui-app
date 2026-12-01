"use client";

import { toast } from "sonner";
import { MOTIVOS_BAJA_CATEGORIA } from "@/modules/categorias/categorias.schema";
import { MotivoModal } from "@/shared/components/motivo-modal";

/**
 * Modal de baja de categoría (UT-13).
 *
 * Solo se abre para dar de baja: reactivar es una acción directa sin modal,
 * igual que en productos y proveedores. Usa `MotivoModal` compartido para
 * unificar el flujo con el resto de módulos.
 *
 * Contrato con `MotivoModal`:
 *   - `onConfirmar(motivo)` hace el PATCH y, si falla, lanza `Error` con el
 *     mensaje del backend. Si resuelve, el modal se cierra solo.
 *   - Tras éxito, se llama a `onSuccess` de la tabla, que refresca la lista.
 */
export function CambiarEstadoCategoriaModal({
  idCategoria,
  nombre,
  productos,
  onClose,
  onSuccess,
}: {
  idCategoria: number;
  nombre: string;
  productos: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  async function confirmar(motivo: string) {
    const res = await fetch(`/api/categorias/${idCategoria}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "inactivo", motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error ?? `Error ${res.status} al dar de baja la categoría`);
    }
    toast.success("Categoría dada de baja", { description: nombre });
    onSuccess();
  }

  return (
    <MotivoModal
      titulo="Dar de baja categoría"
      descripcion={
        <div className="space-y-2">
          <p>
            Categoría: <strong>{nombre}</strong>
          </p>
          {productos > 0 && (
            <p>
              Está asociada a <strong>{productos} producto(s)</strong>. Al darla de baja
              ya no aparecerá al registrar productos nuevos; los productos existentes se
              conservan y siguen operativos.
            </p>
          )}
          <p className="text-muted">El cambio quedará registrado en el historial.</p>
        </div>
      }
      motivos={MOTIVOS_BAJA_CATEGORIA}
      etiquetaMotivo="Motivo de la baja"
      textoConfirmar="Dar de baja"
      tonoBoton="danger"
      onConfirmar={confirmar}
      onClose={onClose}
    />
  );
}
