"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_PROVEEDOR } from "@/modules/proveedores/proveedores.schema";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { ReactivarModal } from "@/shared/components/reactivar-modal";

/**
 * Botón "Dar de baja" / "Reactivar" de un proveedor.
 *
 * Fase 6:
 *   - Baja → `MotivoModal` compartido con `MOTIVOS_BAJA_PROVEEDOR`.
 *   - Reactivar → modal compartido que muestra la razón de la baja (fetch
 *     previo a `/api/proveedores/:id`), igual que categorías y productos.
 *
 * El aviso de "está asociado a N producto(s)" se mueve a la `descripcion`
 * de `MotivoModal` solo cuando `productos > 0`, igual que antes.
 */
export function CambiarEstadoProveedorButton({
  idProveedor,
  nombre,
  estado,
  productos,
  onSuccess,
}: {
  idProveedor: number;
  nombre: string;
  estado: "activo" | "inactivo";
  productos: number;
  onSuccess?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivoBaja, setMotivoBaja] = useState<string | null>(null);
  const [cargandoMotivo, setCargandoMotivo] = useState(false);
  const darDeBaja = estado === "activo";

  // Carga la razón de la baja para mostrarla al reactivar.
  useEffect(() => {
    if (!abierto || darDeBaja) return;
    let cancelado = false;
    setCargandoMotivo(true);
    fetch(`/api/proveedores/${idProveedor}`)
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
  }, [abierto, darDeBaja, idProveedor]);

  function abrir() {
    setMotivoBaja(null);
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
  }

  async function confirmarBaja(motivo: string) {
    const res = await fetch(`/api/proveedores/${idProveedor}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "inactivo", motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error ?? `Error ${res.status} al dar de baja el proveedor`);
    }
    toast.success(json.mensaje ?? "Proveedor dado de baja");
    onSuccess?.();
  }

  async function confirmarReactivar() {
    const res = await fetch(`/api/proveedores/${idProveedor}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "activo", motivo: "" }),
    });
    const json: { error?: string; mensaje?: string } = await res
      .json()
      .catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "No se pudo reactivar el proveedor");
    toast.success(json.mensaje ?? "Proveedor reactivado");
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
          titulo="Dar de baja proveedor"
          descripcion={
            <div className="space-y-2">
              <p>
                Proveedor: <strong>{nombre}</strong>
              </p>
              <p>
                El proveedor dejará de aparecer al asociar proveedores a productos y al
                registrar compras.
                {productos > 0
                  ? ` Actualmente está asociado a ${productos} producto${productos === 1 ? "" : "s"}.`
                  : ""}{" "}
                El cambio quedará registrado en el historial.
              </p>
            </div>
          }
          motivos={MOTIVOS_BAJA_PROVEEDOR}
          etiquetaMotivo="Motivo de la baja"
          textoConfirmar="Dar de baja"
          tonoBoton="danger"
          onConfirmar={confirmarBaja}
          onClose={() => setAbierto(false)}
        />
      )}

      {abierto && !darDeBaja && (
        <ReactivarModal
          entidad="proveedor"
          nombre={nombre}
          motivoBaja={motivoBaja}
          cargandoMotivo={cargandoMotivo}
          descripcion={
            <>
              El proveedor volverá a estar disponible para las operaciones del inventario.
              {productos > 0
                ? ` Actualmente está asociado a ${productos} producto${productos === 1 ? "" : "s"}.`
                : ""}
            </>
          }
          onConfirmar={confirmarReactivar}
          onClose={cerrar}
        />
      )}
    </>
  );
}
