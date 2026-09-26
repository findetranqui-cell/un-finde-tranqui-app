import type { Metadata } from "next";
import { Plus, PackageX } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Mermas" };

export default function Page() {
  return (
    <>
      <PageHeader
        title="Mermas"
        action={
          <LinkButton href="/mermas/nuevo">
            <Plus className="size-4" /> Registrar merma
          </LinkButton>
        }
      />
      <EmptyState
        icon={<PackageX className="size-5" />}
        title="Aún no hay registros"
        action={<LinkButton href="/mermas/nuevo">Registrar merma</LinkButton>}
      >
        Aquí aparecerá el historial de mermas (UT-33) cuando se conecte la base de datos.
      </EmptyState>
    </>
  );
}
