import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCategoria } from "@/lib/categorias";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriaForm } from "@/components/categorias/categoria-form";

export const metadata: Metadata = { title: "Editar categoría" };

// UT-11: Modificar categoría
export default async function EditarCategoriaPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const categoria = await getCategoria(id);
  if (!categoria) notFound();

  return (
    <>
      <PageHeader title="Editar categoría" subtitle={categoria.nombre} />
      <CategoriaForm
        idCategoria={id}
        categoria={{
          nombre: categoria.nombre,
          descripcion: categoria.descripcion ?? "",
          estado: categoria.estado,
        }}
      />
    </>
  );
}
