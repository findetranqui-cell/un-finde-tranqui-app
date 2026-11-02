"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { estadoCategoriaSchema } from "@/lib/validations";
import { Modal } from "@/components/ui/modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";

/** UT-297: dar de baja (con motivo) o reactivar una categoría. Mismo flujo que UT-249. */
export function CambiarEstadoCategoriaButton({
  idCategoria,
  nombre,
  estado,
  productos,
  onSuccess,
}: {
  idCategoria: number;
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
    fetch(`/api/categorias/${idCategoria}`)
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
  }, [abierto, darDeBaja, idCategoria]);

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
    const validado = estadoCategoriaSchema.safeParse({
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
      const respuesta = await fetch(`/api/categorias/${idCategoria}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validado.data),
      });
      const json: { error?: string; mensaje?: string } = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        setError(json.error ?? "No se pudo actualizar el estado de la categoría");
        return;
      }
      toast.success(json.mensaje ?? (darDeBaja ? "Categoría dada de baja" : "Categoría reactivada"));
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
          titulo={darDeBaja ? "Dar de baja categoría" : "Reactivar categoría"}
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
            <Alert tone={darDeBaja ? "warning" : "info"} title={darDeBaja ? "Antes de continuar" : "Reactivar categoría"}>
              {darDeBaja ? (
                <p>
                  La categoría dejará de aparecer al registrar o editar productos.
                  {productos > 0 ? ` Tiene ${productos} producto${productos === 1 ? "" : "s"}, que conservan su categoría.` : ""}
                  {" El cambio quedará registrado en el historial."}
                </p>
              ) : (
                <p>La categoría volverá a estar disponible al registrar productos.</p>
              )}
            </Alert>
            <p className="text-sm text-slate-700">Categoría: <strong>{nombre}</strong></p>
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
                  htmlFor="motivo-baja-categoria"
                  required
                  error={error ?? undefined}
                  hint={!error ? "Mínimo 5 caracteres." : undefined}
                >
                  <Textarea
                    id="motivo-baja-categoria"
                    value={motivo}
                    onChange={(e) => { setMotivo(e.target.value); if (error) setError(null); }}
                    maxLength={255}
                    rows={3}
                    placeholder="Ej: Ya no se venden productos de esta categoría…"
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
