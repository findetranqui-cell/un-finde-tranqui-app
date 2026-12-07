import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft } from "lucide-react";
import { getProductoOpciones } from "@/modules/productos/productos.opciones";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { MovimientoForm } from "@/modules/inventario/components/movimiento-form";

export const metadata: Metadata = { title: "Registrar movimiento" };

export default async function NuevoMovimientoPage({ searchParams }: PageProps<"/movimientos/nuevo">) {
  const usuario = await requerirAccesoPagina("inventario:gestionar");
  const sp = await searchParams;
  const [productos] = await Promise.all([getProductoOpciones()]);
  const productoInicial = Number(sp.producto) || undefined;
  // Las entradas de compras se registran en Compras, con proveedor y detalle.
  // Este formulario queda para salidas y otros movimientos operativos.
  const tipoInicial = "salida";

  return (
    <>
      <PageHeader
        title="Registrar movimiento de inventario"
        subtitle={`Movimientos / Nuevo registro · Usuario actual: ${usuario.nombre}`}
        action={
          <LinkButton href="/movimientos" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al historial
          </LinkButton>
        }
      />
      <MovimientoForm
        productos={productos}
        usuario={usuario.nombre}
        productoInicial={productoInicial}
        tipoInicial={tipoInicial}
      />
    </>
  );
}
