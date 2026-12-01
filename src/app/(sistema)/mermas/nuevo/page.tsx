import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getUsuarioActual } from "@/modules/auth/auth.queries";
import { getProductosMerma, getSiguienteIdMerma } from "@/modules/mermas/mermas.service";
import { codigoMerma } from "@/shared/utils";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { MermaForm } from "@/modules/mermas/components/merma-form";

export const metadata: Metadata = { title: "Registrar merma" };

const fmtFecha = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export default async function Page() {
  const [productos, usuario, siguiente] = await Promise.all([
    getProductosMerma(),
    getUsuarioActual(),
    getSiguienteIdMerma(),
  ]);

  return (
    <>
      <PageHeader
        title="Registrar merma"
        subtitle="Registra las pérdidas de inventario por daño, vencimiento, robo u otro motivo."
        action={
          <LinkButton href="/mermas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <MermaForm
        productos={productos}
        usuario={usuario.nombre}
        fechaRegistro={fmtFecha.format(new Date())}
        numeroDocumento={siguiente !== null ? codigoMerma(siguiente) : null}
      />
    </>
  );
}
