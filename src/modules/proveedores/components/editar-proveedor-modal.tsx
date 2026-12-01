"use client";

import { useEffect, useState } from "react";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";
import type { ProveedorInput } from "@/modules/proveedores/proveedores.schema";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { ProveedorForm } from "./proveedor-form";

export function EditarProveedorModal({
  idProveedor,
  onClose,
  onGuardado,
}: {
  idProveedor: number | null;
  onClose: () => void;
  onGuardado?: () => void;
}) {
  if (idProveedor === null) return null;

  return (
    <Modal titulo="Editar proveedor" onClose={onClose} maxAncho="max-w-4xl">
      <EditarProveedorContenido
        key={idProveedor}
        idProveedor={idProveedor}
        onClose={onClose}
        onGuardado={onGuardado ?? onClose}
      />
    </Modal>
  );
}

function EditarProveedorContenido({
  idProveedor,
  onClose,
  onGuardado,
}: {
  idProveedor: number;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [proveedor, setProveedor] = useState<ProveedorInput | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const control = new AbortController();

    async function cargar() {
      try {
        const respuesta = await fetch(`/api/proveedores/${idProveedor}`, { signal: control.signal });
        const json: { data?: Proveedor; error?: string } = await respuesta.json();
        if (!respuesta.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar el proveedor");
        setProveedor({
          nombre: json.data.nombre,
          ruc: json.data.ruc ?? "",
          direccion: json.data.direccion ?? "",
          contacto: json.data.contacto ?? "",
          telefono: json.data.telefono ?? "",
          email: json.data.email ?? "",
          estado: json.data.estado,
        });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    }

    void cargar();
    return () => control.abort();
  }, [idProveedor]);

  return (
    <>
      {cargando && <p className="py-8 text-center text-muted">Cargando información del proveedor…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {proveedor && (
        <ProveedorForm
          idProveedor={idProveedor}
          proveedor={proveedor}
          onGuardado={onGuardado}
          onCancel={onClose}
        />
      )}
    </>
  );
}
