"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { MOTIVOS_ANULACION_VENTA } from "@/modules/ventas/ventas.schema";
import type { CupoAnulacion } from "@/modules/ventas/ventas.service";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { Alert } from "@/shared/ui/alert";

/**
 * Anula una venta. No la borra: queda registrada como anulada para que el
 * historial y el stock queden cuadrados.
 *
 * Fase 7:
 *   - El modal interno se reemplaza por `MotivoModal` compartido con el
 *     catálogo `MOTIVOS_ANULACION_VENTA` (select + "Otros" → textarea).
 *   - Los dos `<Alert>` existentes (última anulación y "antes de continuar")
 *     se conservan dentro de la `descripcion` del modal.
 *   - El bloqueo por cupo agotado y el aviso "última anulación" siguen igual.
 *   - La validación client-side con `anularVentaSchema` se elimina: el modal
 *     ya bloquea la confirmación con motivos inválidos y el backend valida
 *     con el mismo schema.
 *
 * LÍMITE DE ANULACIONES:
 * El sistema bloquea la anulación si el vendedor o el global del mes (de la
 * venta) ya alcanzaron el 30 % con floor de 1. La barrera definitiva está
 * en la RPC `anular_venta`; este componente solo deshabilita el botón y
 * muestra la advertencia cuando el cupo está por agotarse.
 */
export function AnularVentaButton({
  idVenta,
  documento,
  cupoAnulacion,
  onSuccess,
  icon,
}: {
  idVenta: number;
  documento: string;
  cupoAnulacion?: CupoAnulacion | null;
  onSuccess?: () => void;
  icon?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);

  const bloqueado = cupoAnulacion != null && !cupoAnulacion.puede_anular;
  const ultimaAnulacion =
    cupoAnulacion != null &&
    !bloqueado &&
    (cupoAnulacion.usuario.restantes === 1 || cupoAnulacion.global.restantes === 1);

  function abrir() {
    if (bloqueado) {
      toast.error(
        `Cupo de anulaciones agotado para ${cupoAnulacion?.mes ?? "este mes"}: ` +
          `usuario ${cupoAnulacion?.usuario.anuladas}/${cupoAnulacion?.usuario.cupo}, ` +
          `global ${cupoAnulacion?.global.anuladas}/${cupoAnulacion?.global.cupo}.`,
      );
      return;
    }
    setAbierto(true);
  }

  async function confirmar(motivo: string) {
    const res = await fetch(`/api/ventas/${idVenta}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error ?? `Error ${res.status} al anular la venta`);
    }
    toast.success(json.mensaje ?? "Venta anulada");
    onSuccess?.();
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        disabled={bloqueado}
        title={bloqueado ? "Cupo de anulaciones agotado este mes" : "Anular venta"}
        className="inline-flex items-center gap-1 text-danger hover:underline disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
      >
        {icon}
        Anular
      </button>

      {abierto && (
        <MotivoModal
          titulo={`Anular venta ${documento}`}
          descripcion={
            <div className="space-y-3">
              {ultimaAnulacion && (
                <Alert tone="warning" title="Última anulación disponible este mes">
                  Con esta anulación alcanzarás el límite del 30 % de ventas anuladas
                  {cupoAnulacion?.mes ? ` para ${cupoAnulacion.mes}` : ""}. Después no podrás
                  anular más ventas hasta el próximo mes.
                </Alert>
              )}

              <Alert tone="warning" title="Antes de continuar">
                <ul className="ml-4 list-disc space-y-1 text-[13px]">
                  <li>
                    Una vez anulada, esta venta <strong>no se podrá corregir</strong>.
                  </li>
                  <li>
                    Los productos <strong>vuelven automáticamente al stock</strong>.
                  </li>
                  <li>
                    Quedará registrada con <strong>tu nombre, la fecha y el motivo</strong> que
                    indiques abajo.
                  </li>
                  <li>
                    El cupo se evalúa contra el <strong>mes de emisión de la venta</strong>,
                    no contra el mes actual.
                  </li>
                </ul>
              </Alert>
            </div>
          }
          motivos={MOTIVOS_ANULACION_VENTA}
          etiquetaMotivo="Motivo de la anulación"
          textoConfirmar="Anular venta"
          tonoBoton="danger"
          onConfirmar={confirmar}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}
