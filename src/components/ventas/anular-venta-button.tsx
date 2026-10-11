"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { anularVentaSchema } from "@/lib/validations";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

/**
 * Anula una venta. No la borra: queda registrada como anulada para que el
 * historial y el stock queden cuadrados. El modal explica las consecuencias
 * visibles para quien opera la caja.
 */
export function AnularVentaButton({
  idVenta,
  documento,
  onSuccess,
  icon,
}: {
  idVenta: number;
  documento: string;
  onSuccess?: () => void;
  icon?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  function abrir() {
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
        title="Anular venta"
        className="inline-flex items-center gap-1 text-danger hover:underline"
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
