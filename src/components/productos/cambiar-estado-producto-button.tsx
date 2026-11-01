"use client";

import { useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_PRODUCTO } from "@/lib/validations";
import { MotivoModal } from "@/components/shared/motivo-modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

/**
 * Botón "Dar de baja" / "Reactivar" de un producto.
 *
 * Fase 6:
 *   - Baja → `MotivoModal` compartido con el catálogo `MOTIVOS_BAJA_PRODUCTO`
 *     (select + "Otros" → textarea). La validación del motivo (≥5 chars) la
 *     hace el modal; el backend la repite por seguridad.
 *   - Reactivar → modal de confirmación simple (sin pedir motivo), igual que
 *     hoy. Se mantiene el aviso "El producto volverá a estar disponible…".
 */
export function CambiarEstadoProductoButton({
  idProducto,
  nombre,
  estado,
  onSuccess,
}: {
  idProducto: number;
  nombre: string;
  estado: "activo" | "inactivo";
  onSuccess?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const darDeBaja = estado === "activo";

  function abrir() {
    setError(null);
    setAbierto(true);
  }

  function cerrar() {
    if (!cargando) setAbierto(false);
  }

  /**
   * Llamado por `MotivoModal` al confirmar la baja. Si falla, lanza un
   * `Error` que el propio modal muestra inline; si resuelve, el modal se
   * cierra solo y se llama a `onSuccess`.
   */
  async function confirmarBaja(motivo: string) {
    const res = await fetch(`/api/productos/${idProducto}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "inactivo", motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error ?? `Error ${res.status} al dar de baja el producto`);
    }
    toast.success(json.mensaje ?? "Producto dado de baja");
    onSuccess?.();
  }

  /** Reactivación: sin motivo, sin `MotivoModal`; modal simple de confirmación. */
  async function confirmarReactivar() {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/productos/${idProducto}/estado`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: "activo", motivo: "" }),
      });
      const json: { error?: string; mensaje?: string } = await res
        .json()
        .catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No se pudo reactivar el producto");
        return;
      }
      toast.success(json.mensaje ?? "Producto reactivado");
      setAbierto(false);
      onSuccess?.();
    } catch {
      setError("No se pudo conectar con el servidor");
    } finally {
      setCargando(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className={darDeBaja ? "ml-3 text-danger hover:underline" : "ml-3 text-brand hover:underline"}
      >
        {darDeBaja ? "Dar de baja" : "Reactivar"}
      </button>

      {abierto && darDeBaja && (
        <MotivoModal
          titulo="Dar de baja producto"
          descripcion={
            <div className="space-y-2">
              <p>
                Producto: <strong>{nombre}</strong>
              </p>
              <p>
                El producto dejará de aparecer al registrar ventas. El cambio quedará
                registrado en el historial.
              </p>
            </div>
          }
          motivos={MOTIVOS_BAJA_PRODUCTO}
          etiquetaMotivo="Motivo de la baja"
          textoConfirmar="Dar de baja"
          tonoBoton="danger"
          onConfirmar={confirmarBaja}
          onClose={() => setAbierto(false)}
        />
      )}

      {abierto && !darDeBaja && (
        <Modal
          titulo="Reactivar producto"
          onClose={cerrar}
          footer={
            <>
              <Button variant="secondary" onClick={cerrar} disabled={cargando}>Cancelar</Button>
              <Button variant="primary" onClick={confirmarReactivar} disabled={cargando}>
                {cargando ? "Guardando…" : "Reactivar"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Alert tone="info" title="Reactivar producto">
              El producto volverá a estar disponible para las operaciones del inventario.
            </Alert>
            <p className="text-sm text-slate-700">
              Producto: <strong>{nombre}</strong>
            </p>
            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
