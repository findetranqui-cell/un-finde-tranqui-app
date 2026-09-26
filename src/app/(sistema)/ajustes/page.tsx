import type { Metadata } from "next";
import { Plus, ClipboardCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Ajustes de inventario" };

export default function Page() {
  return (
    <>
      <PageHeader
        title="Ajustes de inventario"
        action={
          <LinkButton href="/ajustes/nuevo">
            <Plus className="size-4" /> Nuevo ajuste
          </LinkButton>
        }
      />
      <EmptyState
        icon={<ClipboardCheck className="size-5" />}
        title="Aún no hay registros"
        action={<LinkButton href="/ajustes/nuevo">Nuevo ajuste</LinkButton>}
      >
        Aquí aparecerá el historial de ajustes con stock anterior, diferencia y stock resultante (UT-32, UT-37).
      </EmptyState>
    </>
  );
}
