import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft } from "lucide-react";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProveedores } from "@/modules/proveedores/proveedores.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { ProductoForm } from "@/modules/productos/components/producto-form";

export const metadata: Metadata = { title: "Nuevo producto" };

export default async function NuevoProductoPage() {
  await requerirAccesoPagina("productos:gestionar");
  const [categorias, proveedores] = await Promise.all([getCategorias(), getProveedores()]);

  return (
    <>
      <PageHeader
        title="Nuevo producto"
        subtitle="Productos / Nuevo producto"
        action={
          <LinkButton href="/productos" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <ProductoForm categorias={categorias} proveedores={proveedores} />
    </>
  );
}
