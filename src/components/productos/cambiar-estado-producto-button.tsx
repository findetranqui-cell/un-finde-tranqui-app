"use client";

import { useState } from "react";
import { toast } from "sonner";
import { estadoProductoSchema } from "@/lib/validations";
import { Modal } from "@/components/ui/modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";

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
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const darDeBaja = estado === "activo";

  function abrir() {
    setMotivo("");
    setError(null);
    setAbierto(true);
  }

  function cerrar() {
    if (!cargando) setAbierto(false);
  }

  async function confirmar() {
    const validado = estadoProductoSchema.safeParse({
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
      const respuesta = await fetch(`/api/productos/${idProducto}/estado`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validado.data),
      });
      const json: { error?: string; mensaje?: string } = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        setError(json.error ?? "No se pudo actualizar el estado del producto");
        return;
      }
      toast.success(json.mensaje ?? (darDeBaja ? "Producto dado de baja" : "Producto reactivado"));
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
          titulo={darDeBaja ? "Dar de baja producto" : "Reactivar producto"}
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
            <Alert tone={darDeBaja ? "warning" : "info"} title={darDeBaja ? "Antes de continuar" : "Reactivar producto"}>
              {darDeBaja ? (
                <p>El producto dejará de aparecer al registrar ventas. El cambio quedará registrado en el historial.</p>
              ) : (
                <p>El producto volverá a estar disponible para las operaciones del inventario.</p>
              )}
            </Alert>
            <p className="text-sm text-slate-700">Producto: <strong>{nombre}</strong></p>
            {darDeBaja && (
              <>
                <Field
                  label="Motivo de la baja"
                  htmlFor="motivo-baja-producto"
                  required
                  error={error ?? undefined}
                  hint={!error ? "Mínimo 5 caracteres." : undefined}
                >
                  <Textarea
                    id="motivo-baja-producto"
                    value={motivo}
                    onChange={(e) => { setMotivo(e.target.value); if (error) setError(null); }}
                    maxLength={255}
                    rows={3}
                    placeholder="Ej: Producto descontinuado, dañado o fuera de catálogo…"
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
