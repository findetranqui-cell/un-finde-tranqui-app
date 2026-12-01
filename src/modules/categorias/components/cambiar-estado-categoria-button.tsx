"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_CATEGORIA } from "@/modules/categorias/categorias.schema";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { ReactivarModal } from "@/shared/components/reactivar-modal";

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
    setMotivoBaja(null);
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
  }

  async function confirmarBaja(motivo: string) {
    const respuesta = await fetch(`/api/categorias/${idCategoria}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "inactivo", motivo }),
    });
    const json: { error?: string; mensaje?: string } = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(json.error ?? "No se pudo dar de baja la categoría");
    toast.success(json.mensaje ?? "Categoría dada de baja");
    onSuccess?.();
  }

  async function confirmarReactivar() {
    const respuesta = await fetch(`/api/categorias/${idCategoria}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "activo", motivo: "" }),
    });
    const json: { error?: string; mensaje?: string } = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(json.error ?? "No se pudo reactivar la categoría");
    toast.success(json.mensaje ?? "Categoría reactivada");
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
          titulo="Dar de baja categoría"
          descripcion={
            <div className="space-y-2">
              <p>Categoría: <strong>{nombre}</strong></p>
              <p>
                La categoría dejará de aparecer al registrar o editar productos.
                {productos > 0
                  ? ` Tiene ${productos} producto${productos === 1 ? "" : "s"}, que conservan su categoría.`
                  : ""} El cambio quedará registrado en el historial.
              </p>
            </div>
          }
          motivos={MOTIVOS_BAJA_CATEGORIA}
          etiquetaMotivo="Motivo de la baja"
          textoConfirmar="Dar de baja"
          tonoBoton="danger"
          onConfirmar={confirmarBaja}
          onClose={cerrar}
        />
      )}

      {abierto && !darDeBaja && (
        <ReactivarModal
          entidad="categoría"
          nombre={nombre}
          descripcion="La categoría volverá a estar disponible al registrar productos."
          motivoBaja={motivoBaja}
          cargandoMotivo={cargandoMotivo}
          onConfirmar={confirmarReactivar}
          onClose={cerrar}
        />
      )}
    </>
  );
}
