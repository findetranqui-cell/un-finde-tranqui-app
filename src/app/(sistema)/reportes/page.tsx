import type { Metadata } from "next";
import { ArrowLeftRight, Boxes, FileBarChart, PackageX, ShoppingCart, TrendingDown } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";

export const metadata: Metadata = { title: "Reportes" };

const REPORTES = [
  {
    titulo: "Movimientos de inventario",
    descripcion: "Entradas y salidas registradas, con filtros por producto, tipo y periodo.",
    icono: <ArrowLeftRight className="size-5" />,
    href: "/reportes/movimientos",
  },
  {
    // UT-36
    titulo: "Indicadores de inventario",
    descripcion: "Stock, valor del inventario a costo y a venta, productos sin stock y por reponer, por categoría.",
    icono: <Boxes className="size-5" />,
    href: "/reportes/inventario",
  },
  {
    // UT-44
    titulo: "Cantidad vendida de productos",
    descripcion: "Unidades vendidas por producto en un periodo, con filtro por categoría.",
    icono: <ShoppingCart className="size-5" />,
    href: "/reportes/vendidos",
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

export default function ReportesPage() {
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
