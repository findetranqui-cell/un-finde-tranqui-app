import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getUsuarioActual, getVentas } from "@/lib/data";
import { obtenerCupoAnulacion } from "@/lib/ventas";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { VentasTable } from "@/components/ventas/ventas-table";

export const metadata: Metadata = { title: "Ventas" };

export default async function VentasPage() {
  const [resultado, usuario] = await Promise.all([
    getVentas({ pagina: 1, limite: 10 }),
    getUsuarioActual(),
  ]);

  // Cupo de anulaciones del mes (política interna: 30 % por usuario y global,
  // con floor de 1). Informativo para la UI; la RPC `anular_venta` es la
  // barrera real.
  const cupoInicial =
    usuario.id_usuario !== null
      ? await obtenerCupoAnulacion(usuario.id_usuario)
      : null;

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
      <VentasTable
        ventas={resultado.data}
        totalInicial={resultado.total}
        cupoInicial={cupoInicial}
      />
    </>
  );
}
