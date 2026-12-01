"use client";

import { useEffect, useState } from "react";
import type { Categoria } from "@/modules/categorias/categorias.types";
import type { CategoriaInput } from "@/modules/categorias/categorias.schema";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { CategoriaForm } from "./categoria-form";

export function EditarCategoriaModal({
  idCategoria,
  onClose,
  onGuardado,
}: {
  idCategoria: number | null;
  onClose: () => void;
  onGuardado?: () => void;
}) {
  if (idCategoria === null) return null;

  return (
    <Modal titulo="Editar categoría" onClose={onClose} maxAncho="max-w-3xl">
      <EditarCategoriaContenido
        key={idCategoria}
        idCategoria={idCategoria}
        onClose={onClose}
        onGuardado={onGuardado ?? onClose}
      />
    </Modal>
  );
}

function EditarCategoriaContenido({
  idCategoria,
  onClose,
  onGuardado,
}: {
  idCategoria: number;
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [categoria, setCategoria] = useState<CategoriaInput | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const control = new AbortController();

    async function cargar() {
      try {
        const respuesta = await fetch(`/api/categorias/${idCategoria}`, { signal: control.signal });
        const json: { data?: Categoria; error?: string } = await respuesta.json();
        if (!respuesta.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar la categoría");
        setCategoria({
          nombre: json.data.nombre,
          descripcion: json.data.descripcion ?? "",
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
  }, [idCategoria]);

  return (
    <>
      {cargando && <p className="py-8 text-center text-muted">Cargando información de la categoría…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {categoria && (
        <CategoriaForm
          idCategoria={idCategoria}
          categoria={categoria}
          onGuardado={onGuardado}
          onCancel={onClose}
        />
      )}
    </>
  );
}
