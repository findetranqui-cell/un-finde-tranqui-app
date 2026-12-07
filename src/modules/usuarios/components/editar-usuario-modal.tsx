"use client";

import { useEffect, useState } from "react";
import type { UsuarioDetalle } from "@/modules/usuarios/usuarios.types";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { UsuarioForm, type DatosUsuarioForm } from "./usuario-form";

export function EditarUsuarioModal({
  idUsuario,
  usuarioActualId,
  onClose,
  onGuardado,
}: {
  idUsuario: string | null;
  usuarioActualId: string | null;
  onClose: () => void;
  onGuardado?: () => void;
}) {
  if (idUsuario === null) return null;

  return (
    <Modal titulo="Editar usuario" onClose={onClose} maxAncho="max-w-3xl">
      <EditarUsuarioContenido
        key={idUsuario}
        idUsuario={idUsuario}
        esCuentaPropia={idUsuario === usuarioActualId}
        onClose={onClose}
        onGuardado={onGuardado ?? onClose}
      />
    </Modal>
  );
}

function EditarUsuarioContenido({
  idUsuario,
  esCuentaPropia,
  onClose,
  onGuardado,
}: {
  idUsuario: string;
  esCuentaPropia: boolean;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [usuario, setUsuario] = useState<DatosUsuarioForm | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const control = new AbortController();

    async function cargar() {
      try {
        const res = await fetch(`/api/usuarios/${idUsuario}`, { signal: control.signal });
        const json: { data?: UsuarioDetalle; error?: string } = await res.json();
        if (!res.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar el usuario");
        setUsuario({
          nombre: json.data.nombre,
          email: json.data.email,
          rol: json.data.rol,
        });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    }

    void cargar();
    return () => control.abort();
  }, [idUsuario]);

  return (
    <>
      {cargando && <p className="py-8 text-center text-muted">Cargando información del usuario…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {usuario && (
        <UsuarioForm
          idUsuario={idUsuario}
          usuario={usuario}
          esCuentaPropia={esCuentaPropia}
          onGuardado={onGuardado}
          onCancel={onClose}
        />
      )}
    </>
  );
}