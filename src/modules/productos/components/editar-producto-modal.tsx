"use client";

import { useEffect, useState } from "react";
import type { Categoria } from "@/modules/categorias/categorias.types";
import type { Producto } from "@/modules/productos/productos.types";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";
import type { ProductoInput } from "@/modules/productos/productos.schema";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { ProductoForm } from "./producto-form";

type ProductoConProveedores = Producto & {
  proveedores?: Array<{ id_proveedor: number; precio_compra: number | string }>;
};

export function EditarProductoModal({
  idProducto,
  categorias,
  proveedores,
  onClose,
  onGuardado,
}: {
  idProducto: number | null;
  categorias: Categoria[];
  proveedores: Proveedor[];
  onClose: () => void;
  onGuardado?: () => void;
}) {
  if (idProducto === null) return null;

  return (
    <Modal titulo="Editar producto" onClose={onClose} maxAncho="max-w-5xl">
      <EditarProductoContenido
        key={idProducto}
        idProducto={idProducto}
        categorias={categorias}
        proveedores={proveedores}
        onClose={onClose}
        onGuardado={onGuardado ?? onClose}
      />
    </Modal>
  );
}

function EditarProductoContenido({
  idProducto,
  categorias,
  proveedores,
  onClose,
  onGuardado,
}: {
  idProducto: number;
  categorias: Categoria[];
  proveedores: Proveedor[];
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [producto, setProducto] = useState<ProductoInput | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const control = new AbortController();

    async function cargar() {
      try {
        const respuesta = await fetch(`/api/productos/${idProducto}`, { signal: control.signal });
        const json: { data?: ProductoConProveedores; error?: string } = await respuesta.json();
        if (!respuesta.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar el producto");

        const p = json.data;
        setProducto({
          id_categoria: p.id_categoria,
          nombre: p.nombre,
          marca: p.marca,
          capacidad: p.capacidad,
          anada: p.anada,
          estado: p.estado,
          stock_actual: p.stock_actual,
          stock_minimo: p.stock_minimo,
          precio_venta: p.precio_venta,
          proveedores: (p.proveedores ?? []).map((pp) => ({
            id_proveedor: pp.id_proveedor,
            precio_compra: Number(pp.precio_compra),
          })),
        });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    }

    void cargar();
    return () => control.abort();
  }, [idProducto]);

  return (
    <>
      {cargando && <p className="py-8 text-center text-muted">Cargando información del producto…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {producto && (
        <ProductoForm
          categorias={categorias}
          proveedores={proveedores}
          idProducto={idProducto}
          producto={producto}
          soloCamposBasicos
          onGuardado={onGuardado}
          onCancel={onClose}
        />
      )}
    </>
  );
}
