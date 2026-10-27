"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { anularVentaSchema } from "@/lib/validations";
import type { CupoAnulacion } from "@/lib/ventas";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

/**
 * Anula una venta. No la borra: queda registrada como anulada para que el
 * historial y el stock queden cuadrados.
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
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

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
    setMotivo("");
    setError(null);
    setAbierto(true);
  }

  function cerrar() {
    if (cargando) return;
    setAbierto(false);
  }

  async function confirmar() {
    const parsed = anularVentaSchema.safeParse({ motivo });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Motivo inválido");
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/ventas/${idVenta}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? `Error ${res.status} al anular la venta`);
        setCargando(false);
        return;
      }
      toast.success(json.mensaje ?? "Venta anulada");
      setAbierto(false);
      onSuccess?.();
    } catch {
      setError("No se pudo conectar con el servidor");
      setCargando(false);
    }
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
        <Modal
          titulo={`Anular venta ${documento}`}
          onClose={cerrar}
          maxAncho="max-w-xl"
          footer={
            <>
              <Button variant="secondary" onClick={cerrar} disabled={cargando}>
                Cancelar
              </Button>
              <Button variant="danger" onClick={confirmar} disabled={cargando}>
                {cargando ? "Anulando…" : "Anular venta"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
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

            <Field
              label="Motivo de la anulación"
              htmlFor="motivo-anulacion"
              required
              error={error ?? undefined}
              hint={!error ? "Mínimo 5 caracteres." : undefined}
            >
              <Textarea
                id="motivo-anulacion"
                value={motivo}
                onChange={(e) => { setMotivo(e.target.value); if (error) setError(null); }}
                maxLength={255}
                rows={3}
                placeholder="Ej: Cliente devolvió el producto, venta duplicada, error de digitación…"
                autoFocus
                aria-invalid={!!error}
              />
            </Field>
            <p className="text-right text-xs text-muted">{motivo.trim().length}/255</p>
          </div>
        </Modal>
      )}
    </>
  );
}
