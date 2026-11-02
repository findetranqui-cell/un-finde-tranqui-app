"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { estadoProveedorSchema } from "@/lib/validations";
import { Modal } from "@/components/ui/modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";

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
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [motivoBaja, setMotivoBaja] = useState<string | null>(null);
  const [cargandoMotivo, setCargandoMotivo] = useState(false);
  const darDeBaja = estado === "activo";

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
    return () => { cancelado = true; };
  }, [abierto, darDeBaja, idProveedor]);

  function abrir() {
    setMotivo("");
    setError(null);
    setMotivoBaja(null);
    setAbierto(true);
  }

  function cerrar() {
    if (!cargando) setAbierto(false);
  }

  async function confirmar() {
    const validado = estadoProveedorSchema.safeParse({
      estado: darDeBaja ? "inactivo" : "activo",
      motivo: darDeBaja ? motivo : "",
    });
    if (!validado.success) {
      setError(validado.error.issues[0]?.message ?? "Motivo inválido");
      return;
    }

    setCargando(true);
    setError(null);
    try {
      const respuesta = await fetch(`/api/proveedores/${idProveedor}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validado.data),
      });
      const json: { error?: string; mensaje?: string } = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        setError(json.error ?? "No se pudo actualizar el estado del proveedor");
        return;
      }
      toast.success(json.mensaje ?? (darDeBaja ? "Proveedor dado de baja" : "Proveedor reactivado"));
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

      {abierto && (
        <Modal
          titulo={darDeBaja ? "Dar de baja proveedor" : "Reactivar proveedor"}
          onClose={cerrar}
          footer={
            <>
              <Button variant="secondary" onClick={cerrar} disabled={cargando}>Cancelar</Button>
              <Button variant={darDeBaja ? "danger" : "primary"} onClick={confirmar} disabled={cargando}>
                {cargando ? "Guardando…" : darDeBaja ? "Dar de baja" : "Reactivar"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Alert tone={darDeBaja ? "warning" : "info"} title={darDeBaja ? "Antes de continuar" : "Reactivar proveedor"}>
              {darDeBaja ? (
                <p>
                  El proveedor dejará de aparecer al asociar proveedores a productos y registrar compras.
                  {productos > 0 ? ` Actualmente está asociado a ${productos} producto${productos === 1 ? "" : "s"}.` : ""}
                  {" El cambio quedará registrado en el historial."}
                </p>
              ) : (
                <p>El proveedor volverá a estar disponible para las operaciones del inventario.</p>
              )}
            </Alert>
            <p className="text-sm text-slate-700">Proveedor: <strong>{nombre}</strong></p>
            {!darDeBaja && (
              <div className="rounded-md border border-border bg-slate-50 px-3 py-2 text-sm">
                <p className="font-semibold text-navy">Razón de la baja</p>
                <p className="mt-1 text-slate-700">
                  {cargandoMotivo ? "Cargando razón…" : motivoBaja ?? "No hay una razón registrada para esta baja."}
                </p>
              </div>
            )}
            {darDeBaja && (
              <>
                <Field
                  label="Motivo de la baja"
                  htmlFor="motivo-baja-proveedor"
                  required
                  error={error ?? undefined}
                  hint={!error ? "Mínimo 5 caracteres." : undefined}
                >
                  <Textarea
                    id="motivo-baja-proveedor"
                    value={motivo}
                    onChange={(e) => { setMotivo(e.target.value); if (error) setError(null); }}
                    maxLength={255}
                    rows={3}
                    placeholder="Ej: Proveedor suspendido o fuera de operación…"
                    autoFocus
                    aria-invalid={!!error}
                  />
                </Field>
                <p className="text-right text-xs text-muted">{motivo.trim().length}/255</p>
              </>
            )}
            {!darDeBaja && error && <p className="text-sm text-danger" role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}
