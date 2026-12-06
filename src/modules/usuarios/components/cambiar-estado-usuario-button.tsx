"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_USUARIO } from "@/modules/usuarios/usuarios.schema";
import { ETIQUETA_ROL, type RolUsuario } from "@/modules/usuarios/usuarios.types";
import { MotivoModal } from "@/shared/components/motivo-modal";
import { ReactivarModal } from "@/shared/components/reactivar-modal";

export function CambiarEstadoUsuarioButton({
  idUsuario,
  nombre,
  email,
  rol,
  estado,
  esCuentaPropia,
  onSuccess,
}: {
  idUsuario: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  estado: "activo" | "inactivo";
  esCuentaPropia: boolean;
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
    fetch(`/api/usuarios/${idUsuario}`)
      .then((res) => res.json())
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
  }, [abierto, darDeBaja, idUsuario]);

  if (esCuentaPropia) {
    return (
      <span
        className="cursor-not-allowed text-xs text-muted"
        title="No puedes dar de baja tu propia cuenta mientras tienes la sesión activa"
      >
        Sesión actual
      </span>
    );
  }

  async function confirmarBaja(motivo: string) {
    const res = await fetch(`/api/usuarios/${idUsuario}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "inactivo", motivo }),
    });
    const json: { error?: string; mensaje?: string } = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "No se pudo dar de baja al usuario");
    toast.success(json.mensaje ?? "Usuario dado de baja");
    onSuccess?.();
  }

  async function confirmarReactivar() {
    const res = await fetch(`/api/usuarios/${idUsuario}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: "activo", motivo: "" }),
    });
    const json: { error?: string; mensaje?: string } = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "No se pudo reactivar al usuario");
    toast.success(json.mensaje ?? "Usuario reactivado");
    onSuccess?.();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMotivoBaja(null);
          setAbierto(true);
        }}
        className={darDeBaja ? "text-danger hover:underline" : "text-brand hover:underline"}
      >
        {darDeBaja ? "Dar de baja" : "Reactivar"}
      </button>

      {abierto && darDeBaja && (
        <MotivoModal
          titulo="Dar de baja usuario"
          descripcion={
            <div className="space-y-2">
              <p>
                Usuario: <strong>{nombre}</strong> ({email}) · {ETIQUETA_ROL[rol]}
              </p>
              <p>
                La cuenta quedará bloqueada de inmediato y no podrá iniciar sesión, pero se
                conservará su historial en ventas, compras y movimientos.
              </p>
            </div>
          }
          motivos={MOTIVOS_BAJA_USUARIO}
          etiquetaMotivo="Motivo de la baja"
          textoConfirmar="Dar de baja"
          tonoBoton="danger"
          onConfirmar={confirmarBaja}
          onClose={() => setAbierto(false)}
        />
      )}

      {abierto && !darDeBaja && (
        <ReactivarModal
          entidad="usuario"
          nombre={`${nombre} (${email})`}
          descripcion="El usuario podrá volver a iniciar sesión con su rol asignado."
          motivoBaja={motivoBaja}
          cargandoMotivo={cargandoMotivo}
          onConfirmar={confirmarReactivar}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}