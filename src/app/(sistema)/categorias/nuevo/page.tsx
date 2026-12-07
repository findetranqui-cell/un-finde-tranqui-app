import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { CategoriaForm } from "@/modules/categorias/components/categoria-form";

export const metadata: Metadata = { title: "Nueva categoría" };

// UT-9: Registrar categoría
export default async function NuevaCategoriaPage() {
  await requerirAccesoPagina("categorias:gestionar");
  return (
    <>
      <PageHeader title="Nueva categoría" subtitle="Registra una categoría para clasificar los productos" />
      <CategoriaForm />
    </>
  );
}
