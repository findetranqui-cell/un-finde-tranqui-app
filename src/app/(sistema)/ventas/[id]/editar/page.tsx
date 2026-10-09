import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getVenta } from "@/lib/data";
import { getProductoOpcionesVenta } from "@/lib/opciones";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { VentaForm } from "@/components/ventas/venta-form";

export const metadata: Metadata = { title: "Editar venta" };

export default async function EditarVentaPage({ params }: PageProps<"/ventas/[id]/editar">) {
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum) || idNum <= 0) notFound();

  const [venta, productos] = await Promise.all([
    getVenta(idNum),
    getProductoOpcionesVenta(),
  ]);
  if (!venta) notFound();

  const readOnly = venta.estado === "anulado";

  return (
    <>
      <PageHeader
        title={readOnly ? `Venta ${venta.serie}-${venta.correlativo} (anulada)` : `Editar venta ${venta.serie}-${venta.correlativo}`}
        subtitle={
          readOnly
            ? `Anulada: ${venta.motivo_anulacion ?? "—"}`
            : "Los movimientos originales no se borran: se generan reversas."
        }
        action={
          <LinkButton href="/ventas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <VentaForm
        venta={venta}
        productos={productos}
        readOnly={readOnly}
      />
    </>
  );
}
