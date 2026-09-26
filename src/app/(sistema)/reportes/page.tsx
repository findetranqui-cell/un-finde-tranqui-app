import type { Metadata } from "next";
import { FileBarChart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Reportes" };

export default function Page() {
  return (
    <>
      <PageHeader title="Reportes" />
      <EmptyState icon={<FileBarChart className="size-5" />} title="Módulo en construcción">
        Pendiente: UT-24, UT-32, UT-33, UT-37 y exportación a Excel/PDF (UT-43).
      </EmptyState>
    </>
  );
}
