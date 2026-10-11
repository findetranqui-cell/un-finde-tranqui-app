import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getEntradas } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EntradasTable } from "@/components/entradas/entradas-table";

export const metadata: Metadata = { title: "Compras" };

export default async function EntradasPage() {
  const { total, filas } = await getEntradas(100);
  return (
    <>
      <PageHeader
        title="Compras e ingresos"
        subtitle={`Últimas ${filas.length} de ${total} compras registradas`}
        action={<LinkButton href="/entradas/nueva"><Plus className="size-4" /> Registrar compra</LinkButton>}
      />
      <EntradasTable entradas={filas} />
    </>
  );
}
