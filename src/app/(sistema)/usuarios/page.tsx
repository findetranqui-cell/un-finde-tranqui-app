import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { Users } from "lucide-react";
import { PageHeader } from "@/shared/ui/page-header";
import { EmptyState } from "@/shared/ui/empty-state";

export const metadata: Metadata = { title: "Usuarios" };

export default async function Page() {
  await requerirAccesoPagina("usuarios:gestionar");
  return (
    <>
      <PageHeader title="Usuarios" />
      <EmptyState icon={<Users className="size-5" />} title="Módulo en construcción">
        Pendiente: UT-3 a UT-6 (registrar, consultar, modificar y gestionar estado de usuarios).
      </EmptyState>
    </>
  );
}
