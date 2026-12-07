import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProducto } from "@/modules/productos/productos.queries";
import { getProveedoresTodos } from "@/modules/proveedores/proveedores.service";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { ProductoForm } from "@/modules/productos/components/producto-form";

export const metadata: Metadata = { title: "Editar producto" };

// UT-16: Modificar información de producto
// UT-27: también se gestiona la asociación de proveedores desde este
//        formulario. Se cargan TODOS los proveedores (activos e inactivos)
//        para poder conservar los ya asociados que hayan quedado inactivos
//        (decisión 4b) y prohibir añadir otros inactivos.
export default async function EditarProductoPage({ params }: PageProps<"/productos/[id]/editar">) {
  await requerirAccesoPagina("productos:gestionar");
  const { id } = await params;
  const [p, categorias, proveedores] = await Promise.all([
    getProducto(Number(id)),
    getCategorias(),
    getProveedoresTodos(),
  ]);
  if (!p) notFound();

  return (
    <>
      <PageHeader
        title={`Editar: ${p.nombre}`}
        subtitle={`Productos / Editar / ID ${p.id_producto}`}
        action={
          <LinkButton href="/productos" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <ProductoForm
        categorias={categorias}
        proveedores={proveedores}
        idProducto={p.id_producto}
        producto={{
          id_categoria: p.id_categoria,
          nombre: p.nombre,
          marca: p.marca,
          capacidad: p.capacidad,
          anada: p.anada,
          estado: p.estado,
          stock_actual: p.stock_actual,
          stock_minimo: p.stock_minimo,
          precio_venta: p.precio_venta,
          proveedores: p.proveedores,
        }}
      />
    </>
  );
}
