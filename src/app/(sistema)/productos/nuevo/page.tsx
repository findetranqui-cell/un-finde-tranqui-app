import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getCategorias, getProveedores } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { ProductoForm } from "@/components/productos/producto-form";

export const metadata: Metadata = { title: "Nuevo producto" };

export default async function NuevoProductoPage() {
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
