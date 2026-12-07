import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { tienePermiso } from "@/modules/auth/permisos";
import { getVentas } from "@/modules/ventas/ventas.queries";
import { obtenerCupoAnulacion } from "@/modules/ventas/ventas.service";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { VentasTable } from "@/modules/ventas/components/ventas-table";

export const metadata: Metadata = { title: "Ventas" };

export default async function VentasPage() {
  const usuario = await requerirAccesoPagina("ventas:ver");
  const puedeCrear = tienePermiso(usuario.rol, "ventas:crear");
  const puedeAnularTodas = tienePermiso(usuario.rol, "ventas:anular_todas");
  const puedeAnularPropias = tienePermiso(usuario.rol, "ventas:anular_propias");

  const [resultado, cupoInicial] = await Promise.all([
    getVentas({ pagina: 1, limite: 10 }),
    usuario.id_usuario !== null
      ? obtenerCupoAnulacion(usuario.id_usuario)
      : Promise.resolve(null),
  ]);

  return (
    <>
      <PageHeader
        title="Ventas"
        subtitle={`${resultado.total} ventas registradas`}
        action={
          puedeCrear ? (
            <LinkButton href="/ventas/nueva">
              <Plus className="size-4" /> Nueva venta
            </LinkButton>
          ) : undefined
        }
      />
      <VentasTable
        ventas={resultado.data}
        totalInicial={resultado.total}
        cupoInicial={cupoInicial}
        usuarioActualId={usuario.id_usuario}
        puedeAnularTodas={puedeAnularTodas}
        puedeAnularPropias={puedeAnularPropias}
      />
    </>
  );
}