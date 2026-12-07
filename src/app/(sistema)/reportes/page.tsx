import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeftRight, FileBarChart, PackageX, TrendingDown } from "lucide-react";
import { PageHeader } from "@/shared/ui/page-header";
import { Card } from "@/shared/ui/card";
import { LinkButton } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/status-pill";

export const metadata: Metadata = { title: "Reportes" };

const REPORTES = [
  {
    titulo: "Movimientos de inventario",
    descripcion: "Entradas y salidas registradas, con filtros por producto, tipo y periodo.",
    icono: <ArrowLeftRight className="size-5" />,
    href: "/reportes/movimientos",
  },
  {
    titulo: "Mermas",
    descripcion: "Pérdidas por producto vencido, roto o derramado y su costo.",
    icono: <PackageX className="size-5" />,
  },
  {
    titulo: "Productos bajo stock mínimo",
    descripcion: "Productos que requieren reposición.",
    icono: <TrendingDown className="size-5" />,
  },
];

export default async function ReportesPage() {
  await requerirAccesoPagina("reportes:ver");
  return (
    <>
      <PageHeader title="Reportes" subtitle="Reportes de inventario de la licorería" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {REPORTES.map((r) => (
          <Card key={r.titulo} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand">{r.icono}</span>
              {!r.href && <StatusPill tone="neutral">Próximamente</StatusPill>}
            </div>
            <h2 className="mt-4 text-[15px] font-semibold text-navy">{r.titulo}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{r.descripcion}</p>
            {r.href && (
              <LinkButton href={r.href} className="mt-5 self-start">
                <FileBarChart className="size-4" /> Generar reporte
              </LinkButton>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
