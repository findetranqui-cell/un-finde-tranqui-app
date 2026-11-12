"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

/**
 * Modal compartido para reactivar categorías, productos y proveedores.
 * Mantiene el mismo contexto, estado de carga y manejo de errores en los
 * tres catálogos.
 */
export function ReactivarModal({
  entidad,
  nombre,
  descripcion,
  motivoBaja,
  cargandoMotivo = false,
  onConfirmar,
  onClose,
}: {
  entidad: "categoría" | "producto" | "proveedor";
  nombre: string;
  descripcion?: React.ReactNode;
  motivoBaja?: string | null;
  cargandoMotivo?: boolean;
  onConfirmar: () => Promise<void>;
  onClose: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmar() {
    setEnviando(true);
    setError(null);
    try {
      await onConfirmar();
      onClose();
    } catch (e) {
      setError((e as Error).message || `No se pudo reactivar el ${entidad}`);
    } finally {
      setEnviando(false);
    }
  }

  function cerrar() {
    if (!enviando) onClose();
  }

  return (
    <Modal
      titulo={`Reactivar ${entidad}`}
      onClose={cerrar}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={confirmar} disabled={enviando}>
            {enviando ? "Guardando…" : "Reactivar"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="info" title={`Reactivar ${entidad}`}>
          {descripcion ?? `El ${entidad} volverá a estar disponible para las operaciones del inventario.`}
        </Alert>
        <p className="text-sm text-slate-700">
          {entidad[0].toUpperCase() + entidad.slice(1)}: <strong>{nombre}</strong>
        </p>
        <div className="rounded-md border border-border bg-slate-50 px-3 py-2 text-sm">
          <p className="font-semibold text-navy">Razón de la baja</p>
          <p className="mt-1 text-slate-700">
            {cargandoMotivo
              ? "Cargando razón…"
              : motivoBaja ?? "No hay una razón registrada para esta baja."}
          </p>
        </div>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
