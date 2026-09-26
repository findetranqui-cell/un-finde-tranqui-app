import type { Metadata } from "next";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Usuarios" };

export default function Page() {
  return (
    <>
      <PageHeader title="Usuarios" />
      <EmptyState icon={<Users className="size-5" />} title="Módulo en construcción">
        Pendiente: UT-3 a UT-6 (registrar, consultar, modificar y gestionar estado de usuarios).
      </EmptyState>
    </>
  );
}
