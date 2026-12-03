import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { GeneradorCompraSugerida } from "@/modules/compras-sugeridas/components/generador-compra-sugerida";

export const metadata: Metadata = { title: "Generar compra sugerida" };

/** Fecha local en formato ISO (YYYY-MM-DD) sin desfase UTC. */
function hoyLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

/** Ventana por defecto de la HU: últimos 30 días. */
function hace30Dias(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toLocaleDateString("en-CA");
}

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * UT-247 · Generador de compra sugerida.
 *
 * La página es server-only y no consulta nada: toda la interacción (elegir
 * periodo, cargar proveedores, elegir productos, ajustar cantidades) vive en
 * el componente cliente. Los query params `?desde&hasta` permiten abrir el
 * generador ya con un rango concreto (por ejemplo desde el dashboard).
 */
export default async function Page({ searchParams }: PageProps<"/compras-sugeridas/nueva">) {
  await requerirAccesoPagina("compras:gestionar");
  const sp = await searchParams;
  const desdeRaw = typeof sp.desde === "string" ? sp.desde : "";
  const hastaRaw = typeof sp.hasta === "string" ? sp.hasta : "";
  const desde = FECHA_ISO.test(desdeRaw) ? desdeRaw : hace30Dias();
  const hasta = FECHA_ISO.test(hastaRaw) ? hastaRaw : hoyLocal();

  return (
    <>
      <PageHeader
        title="Generar compra sugerida"
        subtitle="Analiza los productos más vendidos del periodo y repón los que están en o bajo el stock mínimo."
        action={
          <LinkButton href="/entradas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver a compras
          </LinkButton>
        }
      />
      <GeneradorCompraSugerida desdeInicial={desde} hastaInicial={hasta} />
    </>
  );
}
