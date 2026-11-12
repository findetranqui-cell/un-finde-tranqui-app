"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { motivoFinal } from "@/lib/utils";

/**
 * Modal compartido para dar de baja o anular cualquier entidad.
 *
 * Sustituye los textos libres que cada botón manejaba por su cuenta
 * (`AnularVentaButton`, `CambiarEstadoProductoButton`,
 * `CambiarEstadoProveedorButton`, `AnularEntradaButton` y el botón de la
 * tabla de categorías). El objetivo es que los 5 módulos se vean y se
 * comporten igual: un select con motivos predefinidos, y si el usuario
 * elige "Otros", una caja de texto libre.
 *
 * Contrato con el caller:
 *   - `onConfirmar(motivo)`: hace el fetch y, si falla, **lanza** un
 *     `Error` con el mensaje que quiera mostrar al usuario. Si resuelve,
 *     asumimos éxito: el modal se cierra solo.
 *   - `onClose()`: el caller cierra su estado de "abierto".
 *
 * Validación local:
 *   - `opcion === ""` → botón deshabilitado.
 *   - `opcion === "Otros"` y `textoLibre.trim().length < 5` → botón
 *     deshabilitado y contador `n/255` visible.
 *   - Cualquier otro motivo → botón habilitado.
 *
 * El motivo final se calcula con `motivoFinal()` (regla "Opción A"):
 *   - "Otros" → se persiste el texto libre recortado.
 *   - Cualquier otra opción → se persiste la opción tal cual.
 */
export function MotivoModal({
  titulo,
  descripcion,
  motivos,
  etiquetaMotivo = "Motivo de la baja",
  textoConfirmar = "Dar de baja",
  tonoBoton = "danger",
  onConfirmar,
  onClose,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  motivos: readonly string[];
  etiquetaMotivo?: string;
  textoConfirmar?: string;
  tonoBoton?: "danger" | "primary";
  onConfirmar: (motivo: string) => Promise<void>;
  onClose: () => void;
}) {
  const [opcion, setOpcion] = useState("");
  const [textoLibre, setTextoLibre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const esOtros = opcion === "Otros";
  const motivoValido = esOtros
    ? textoLibre.trim().length >= 5
    : opcion !== "";
  const puedeConfirmar = motivoValido && !enviando;

  function cambiarOpcion(nueva: string) {
    setOpcion(nueva);
    setErrorServidor(null);
    if (nueva !== "Otros") setTextoLibre("");
  }

  function cambiarTextoLibre(valor: string) {
    setTextoLibre(valor);
    if (errorServidor) setErrorServidor(null);
  }

  async function confirmar() {
    if (!puedeConfirmar) return;
    setEnviando(true);
    setErrorServidor(null);
    try {
      await onConfirmar(motivoFinal(opcion, textoLibre));
      onClose();
    } catch (e) {
      setErrorServidor((e as Error).message || "No se pudo completar la operación");
      setEnviando(false);
    }
  }

  function cerrar() {
    if (enviando) return; // evita cerrar a mitad del fetch
    onClose();
  }

  return (
    <Modal
      titulo={titulo}
      onClose={cerrar}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant={tonoBoton} onClick={confirmar} disabled={!puedeConfirmar}>
            {enviando ? "Guardando…" : textoConfirmar}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {descripcion && (
          <div className="text-sm text-slate-700">{descripcion}</div>
        )}

        {errorServidor && (
          <Alert tone="danger" title="No se pudo completar la operación">
            {errorServidor}
          </Alert>
        )}

        <Field label={etiquetaMotivo} htmlFor="motivo-modal-select" required>
          <Select
            id="motivo-modal-select"
            value={opcion}
            onChange={(e) => cambiarOpcion(e.target.value)}
            disabled={enviando}
            autoFocus
          >
            <option value="">Selecciona un motivo…</option>
            {motivos.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </Field>

        {esOtros && (
          <>
            <Field
              label="Describe el motivo"
              htmlFor="motivo-modal-texto"
              required
              hint="Mínimo 5 caracteres."
            >
              <Textarea
                id="motivo-modal-texto"
                value={textoLibre}
                onChange={(e) => cambiarTextoLibre(e.target.value)}
                maxLength={255}
                rows={3}
                placeholder="Escribe el motivo con tus palabras…"
                disabled={enviando}
                aria-invalid={textoLibre.length > 0 && textoLibre.trim().length < 5}
              />
            </Field>
            <p className="text-right text-xs text-muted">{textoLibre.trim().length}/255</p>
          </>
        )}
      </div>
    </Modal>
  );
}
