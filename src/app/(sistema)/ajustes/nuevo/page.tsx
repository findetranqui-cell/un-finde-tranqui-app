import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getUsuarioActual } from "@/lib/data";
import { getProductoOpciones } from "@/lib/opciones";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { AjusteForm } from "@/components/inventario/ajuste-form";

export const metadata: Metadata = { title: "Nuevo ajuste de inventario" };

export default async function Page() {
  const [productos, usuario] = await Promise.all([getProductoOpciones(), getUsuarioActual()]);

  return (
    <>
      <PageHeader
        title="Nuevo ajuste de inventario"
        subtitle={`Ajustes / Nuevo registro · Usuario actual: ${usuario.nombre}`}
        action={
          <LinkButton href="/ajustes" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <AjusteForm productos={productos} usuario={usuario.nombre} />
    </>
  );
}
