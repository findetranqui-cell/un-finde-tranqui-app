import type { Metadata } from "next";
import { Tags } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Categorías" };

export default function Page() {
  return (
    <>
      <PageHeader title="Categorías" />
      <EmptyState icon={<Tags className="size-5" />} title="Módulo en construcción">
        Pendiente: UT-9 a UT-13 (registrar, consultar, modificar y gestionar estado de categorías).
      </EmptyState>
    </>
  );
}
