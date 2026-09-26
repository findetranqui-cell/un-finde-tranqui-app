import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getCategorias, getProductos } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { ProductosTable } from "@/components/productos/productos-table";

export const metadata: Metadata = { title: "Productos" };

// UT-15: Consultar información de productos
export default async function ProductosPage() {
  const [productos, categorias] = await Promise.all([getProductos(), getCategorias()]);
  const categoriasActivas = categorias.filter((c) => c.estado === "activo");

  return (
    <>
      <PageHeader
        title="Productos"
        subtitle={`${productos.length} productos registrados · ${categoriasActivas.length} categorías activas`}
        action={
          <LinkButton href="/productos/nuevo">
            <Plus className="size-4" /> Nuevo producto
          </LinkButton>
        }
      />
      <ProductosTable productos={productos} categorias={categorias} />
    </>
  );
}
