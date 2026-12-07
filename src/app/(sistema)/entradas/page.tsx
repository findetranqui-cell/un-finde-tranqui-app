import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { Plus, Sparkles } from "lucide-react";
import { getEntradas } from "@/modules/entradas/entradas.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { EntradasTable } from "@/modules/entradas/components/entradas-table";

export const metadata: Metadata = { title: "Compras" };

export default async function EntradasPage() {
  await requerirAccesoPagina("compras:ver");
  const { total, filas } = await getEntradas(100);
  return (
    <>
      <PageHeader
        title="Compras e ingresos"
        subtitle={`Últimas ${filas.length} de ${total} compras registradas`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* UT-247: acceso rápido al generador de compra sugerida. */}
            <LinkButton href="/compras-sugeridas" variant="secondary">
              <Sparkles className="size-4" /> Compra sugerida
            </LinkButton>
            <LinkButton href="/entradas/nueva">
              <Plus className="size-4" /> Registrar compra
            </LinkButton>
          </div>
        }
      />
      <EntradasTable entradas={filas} />
    </>
  );
}
