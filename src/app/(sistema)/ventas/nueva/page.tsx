import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getUsuarioActual } from "@/modules/auth/auth.queries";
import { getProductoOpcionesVenta } from "@/modules/productos/productos.opciones";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { VentaForm } from "@/modules/ventas/components/venta-form";

export const metadata: Metadata = { title: "Nueva venta" };

export default async function NuevaVentaPage() {
  const [productos, usuario] = await Promise.all([getProductoOpcionesVenta(), getUsuarioActual()]);

  return (
    <>
      <PageHeader
        title="Nueva venta"
        subtitle={`Ventas / Nuevo registro · Caja: ${usuario.nombre}`}
        action={
          <LinkButton href="/ventas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <VentaForm productos={productos} />
    </>
  );
}
