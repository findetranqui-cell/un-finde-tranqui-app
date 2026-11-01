"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_PROVEEDOR } from "@/lib/validations";
import { MotivoModal } from "@/components/shared/motivo-modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

/**
 * Botón "Dar de baja" / "Reactivar" de un proveedor.
 *
 * Fase 6:
 *   - Baja → `MotivoModal` compartido con `MOTIVOS_BAJA_PROVEEDOR`.
 *   - Reactivar → modal de confirmación simple que muestra la razón de la
 *     baja (fetch previo a `/api/proveedores/:id`), igual que hoy. No se
 *     pide motivo nuevo.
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
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    setError(null);
    setMotivoBaja(null);
    setAbierto(true);
  }

  function cerrar() {
    if (!cargando) setAbierto(false);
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
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(`/api/proveedores/${idProveedor}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: "activo", motivo: "" }),
      });
      const json: { error?: string; mensaje?: string } = await res
        .json()
        .catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No se pudo reactivar el proveedor");
        return;
      }
      toast.success(json.mensaje ?? "Proveedor reactivado");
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
        <Modal
          titulo="Reactivar proveedor"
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
            <Alert tone="info" title="Reactivar proveedor">
              El proveedor volverá a estar disponible para las operaciones del inventario.
            </Alert>
            <p className="text-sm text-slate-700">
              Proveedor: <strong>{nombre}</strong>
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
      )}
    </>
  );
}
