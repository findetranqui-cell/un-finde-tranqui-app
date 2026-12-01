"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MOTIVOS_ANULACION_ENTRADA } from "@/modules/entradas/entradas.schema";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { Button } from "@/shared/ui/button";

/**
 * Anula una compra/entrada sin borrarla.
 *
 * Fase 8:
 *   - Antes usaba `window.confirm` + `window.prompt` (sin UI propia, sin
 *     validación in-situ y con un look inconsistente con el resto del
 *     sistema). Ahora usa `MotivoModal` compartido con el catálogo
 *     `MOTIVOS_ANULACION_ENTRADA` (select + "Otros" → textarea).
 *   - El aviso "La compra no se borrará: se crearán movimientos inversos…"
 *     se conserva como `descripcion` del modal.
 *   - El POST a `/api/entradas/:id` no cambia: la RPC `anular_entrada`
 *     sigue siendo la autoridad.
 *
 * La firma pública se mantiene (`{ id }`) para no tocar la página de
 * detalle que ya lo consume. El título del modal usa el id de la compra
 * como identificador, que es lo único disponible aquí.
 */
export function AnularEntradaButton({ id }: { id: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  async function confirmar(motivo: string) {
    const res = await fetch(`/api/entradas/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error ?? `Error ${res.status} al anular la compra`);
    }
    toast.success(json.mensaje ?? "Compra anulada y stock revertido");
    router.refresh();
  }

  return (
    <>
      <Button variant="danger" onClick={() => setAbierto(true)}>
        Anular compra
      </Button>

      {abierto && (
        <MotivoModal
          titulo={`Anular compra #${id}`}
          descripcion={
            <div className="space-y-2">
              <p>
                La compra <strong>no se borrará</strong>: se crearán movimientos inversos
                y se conservará la auditoría. El stock se revertirá automáticamente.
              </p>
              <p className="text-muted">
                Una vez anulada, esta compra no se podrá reactivar. Para corregir, registra
                una nueva compra.
              </p>
            </div>
          }
          motivos={MOTIVOS_ANULACION_ENTRADA}
          etiquetaMotivo="Motivo de la anulación"
          textoConfirmar="Anular compra"
          tonoBoton="danger"
          onConfirmar={confirmar}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}
