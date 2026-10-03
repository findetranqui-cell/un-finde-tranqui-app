import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriaForm } from "@/components/categorias/categoria-form";

export const metadata: Metadata = { title: "Nueva categoría" };

// UT-9: Registrar categoría
export default function NuevaCategoriaPage() {
  return (
    <>
      <PageHeader title="Nueva categoría" subtitle="Registra una categoría para clasificar los productos" />
      <CategoriaForm />
    </>
  );
}
