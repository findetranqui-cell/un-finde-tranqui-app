"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_PRODUCTO } from "@/modules/productos/productos.schema";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { ReactivarModal } from "@/shared/components/reactivar-modal";

/**
 * Botón "Dar de baja" / "Reactivar" de un producto.
 *
 * Fase 6:
 *   - Baja → `MotivoModal` compartido con el catálogo `MOTIVOS_BAJA_PRODUCTO`
 *     (select + "Otros" → textarea). La validación del motivo (≥5 chars) la
 *     hace el modal; el backend la repite por seguridad.
 *   - Reactivar → modal compartido que muestra la razón de la baja, igual que
 *     categorías y proveedores.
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
  const [motivoBaja, setMotivoBaja] = useState<string | null>(null);
  const [cargandoMotivo, setCargandoMotivo] = useState(false);
  const darDeBaja = estado === "activo";

  useEffect(() => {
    if (!abierto || darDeBaja) return;
    let cancelado = false;
    setCargandoMotivo(true);
    fetch(`/api/productos/${idProducto}`)
      .then((respuesta) => respuesta.json())
      .then((json: { data?: { motivo_baja?: string | null } }) => {
        if (!cancelado) setMotivoBaja(json.data?.motivo_baja ?? null);
      })
      .catch(() => {
        if (!cancelado) setMotivoBaja(null);
      })
      .finally(() => {
        if (!cancelado) setCargandoMotivo(false);
      });
    return () => {
      cancelado = true;
    };
  }, [abierto, darDeBaja, idProducto]);

  function abrir() {
    setMotivoBaja(null);
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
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

  /** Reactivación: no pide un motivo nuevo y muestra la razón registrada. */
  async function confirmarReactivar() {
    const res = await fetch(`/api/productos/${idProducto}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "activo", motivo: "" }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "No se pudo reactivar el producto");
    toast.success(json.mensaje ?? "Producto reactivado");
    onSuccess?.();
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className={darDeBaja ? "text-danger hover:underline" : "text-brand hover:underline"}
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
        <ReactivarModal
          entidad="producto"
          nombre={nombre}
          motivoBaja={motivoBaja}
          cargandoMotivo={cargandoMotivo}
          onConfirmar={confirmarReactivar}
          onClose={cerrar}
        />
      )}
    </>
  );
}
