import type { Metadata } from "next";
import { AlertTriangle, ArrowLeft, Boxes, CircleSlash, PackageCheck, Wallet } from "lucide-react";
import { getIndicadoresInventario } from "@/lib/reportes-inventario";
import { cn, formatNumber, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";
import { Card, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Indicadores de inventario" };

/** UT-36: Visualizar indicadores de inventario. */
export default async function IndicadoresInventarioPage() {
  return (
    <>
      <PageHeader
        title="Indicadores de inventario"
        subtitle="Stock, valor del inventario y productos por reponer"
        action={
          <LinkButton href="/reportes" variant="secondary">
            <ArrowLeft className="size-4" /> Reportes
          </LinkButton>
        }
      />
      <IndicadoresInventario />
    </>
  );
}

async function IndicadoresInventario() {
  const ind = await getIndicadoresInventario();

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Productos activos"
          value={formatNumber(ind.productosActivos)}
          note={`${formatNumber(ind.unidades)} unidades en almacén`}
          icon={<Boxes className="size-4" />}
        />
        <KpiCard
          label="Valor del inventario (costo)"
          value={formatSoles(ind.valorCosto)}
          note={ind.sinCosto > 0 ? `${ind.sinCosto} producto(s) sin precio de compra` : "Según último precio de compra"}
          tone={ind.sinCosto > 0 ? "warning" : "neutral"}
          icon={<Wallet className="size-4" />}
        />
        <KpiCard
          label="Valor del inventario (venta)"
          value={formatSoles(ind.valorVenta)}
          note={ind.valorCosto > 0 ? `Margen potencial ${formatSoles(ind.valorVenta - ind.valorCosto)}` : "A precio de venta"}
          icon={<PackageCheck className="size-4" />}
        />
        <KpiCard
          label="Productos sin stock"
          value={formatNumber(ind.sinStock)}
          note={ind.sinStock > 0 ? "No se pueden vender" : "Todos tienen stock"}
          tone={ind.sinStock > 0 ? "danger" : "success"}
          icon={<CircleSlash className="size-4" />}
        />
        <KpiCard
          label="Productos bajo stock mínimo"
          value={formatNumber(ind.bajoMinimo)}
          note={ind.bajoMinimo > 0 ? "Requieren reposición" : "Todo en orden"}
          tone={ind.bajoMinimo > 0 ? "warning" : "success"}
          icon={<AlertTriangle className="size-4" />}
        />
      </div>

      <Card className="mt-6">
        <CardHeader title="Inventario por categoría" />
        {ind.porCategoria.length === 0 ? (
          <p className="p-5 text-sm text-muted">No hay productos activos registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Categoría</th>
                  <th className="px-5 py-3 text-right font-medium">Productos</th>
                  <th className="px-5 py-3 text-right font-medium">Unidades</th>
                  <th className="px-5 py-3 text-right font-medium">Valor costo</th>
                  <th className="px-5 py-3 text-right font-medium">Valor venta</th>
                  <th className="px-5 py-3 text-right font-medium">Por reponer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ind.porCategoria.map((c) => (
                  <tr key={c.categoria} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{c.categoria}</td>
                    <td className="px-5 py-3 text-right font-mono">{formatNumber(c.productos)}</td>
                    <td className="px-5 py-3 text-right font-mono">{formatNumber(c.unidades)}</td>
                    <td className="px-5 py-3 text-right font-mono">{formatSoles(c.valorCosto)}</td>
                    <td className="px-5 py-3 text-right font-mono">{formatSoles(c.valorVenta)}</td>
                    <td className={cn("px-5 py-3 text-right font-mono", c.bajoMinimo > 0 && "text-warning")}>
                      {formatNumber(c.bajoMinimo)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border bg-slate-50 font-medium">
                <tr>
                  <td className="px-5 py-3">Total</td>
                  <td className="px-5 py-3 text-right font-mono">{formatNumber(ind.productosActivos)}</td>
                  <td className="px-5 py-3 text-right font-mono">{formatNumber(ind.unidades)}</td>
                  <td className="px-5 py-3 text-right font-mono">{formatSoles(ind.valorCosto)}</td>
                  <td className="px-5 py-3 text-right font-mono">{formatSoles(ind.valorVenta)}</td>
                  <td className="px-5 py-3 text-right font-mono">{formatNumber(ind.sinStock + ind.bajoMinimo)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
