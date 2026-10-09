import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getVentas } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { VentasTable } from "@/components/ventas/ventas-table";

export const metadata: Metadata = { title: "Ventas" };

export default async function VentasPage() {
  const resultado = await getVentas({ pagina: 1, limite: 10 });

  return (
    <>
      <PageHeader
        title="Ventas"
        subtitle={`${resultado.total} ventas registradas`}
        action={
          <LinkButton href="/ventas/nueva">
            <Plus className="size-4" /> Nueva venta
          </LinkButton>
        }
      />
      <VentasTable ventas={resultado.data} totalInicial={resultado.total} />
    </>
  );
}
