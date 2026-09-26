import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getUsuarioActual } from "@/lib/data";
import { getProductoOpciones } from "@/lib/opciones";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { MermaForm } from "@/components/inventario/merma-form";

export const metadata: Metadata = { title: "Registrar merma" };

export default async function Page() {
  const [productos, usuario] = await Promise.all([getProductoOpciones(), getUsuarioActual()]);

  return (
    <>
      <PageHeader
        title="Registrar merma"
        subtitle={`Mermas / Nuevo registro · Usuario actual: ${usuario.nombre}`}
        action={
          <LinkButton href="/mermas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <MermaForm productos={productos} usuario={usuario.nombre} />
    </>
  );
}
