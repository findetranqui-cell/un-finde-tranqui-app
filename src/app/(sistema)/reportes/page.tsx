import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Boxes, CircleSlash, PackageCheck, Receipt, ShoppingCart, Wallet } from "lucide-react";
import { getCategorias } from "@/lib/data";
import {
  getCantidadVendida,
  getIndicadoresInventario,
  normalizarFiltroVendidos,
  type FiltroVendidos,
} from "@/lib/reportes";
import { cn, formatNumber, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Reportes" };

type Vista = "inventario" | "vendidos";

const VISTAS: { id: Vista; label: string }[] = [
  { id: "inventario", label: "Indicadores de inventario" },
  { id: "vendidos", label: "Cantidad vendida" },
];

export default async function ReportesPage({ searchParams }: PageProps<"/reportes">) {
  const sp = await searchParams;
  const vista: Vista = sp.vista === "vendidos" ? "vendidos" : "inventario";

  return (
    <>
      <PageHeader title="Reportes" subtitle="Indicadores de inventario y productos vendidos" />

      <nav className="mb-6 flex gap-1 border-b border-border" aria-label="Reportes">
        {VISTAS.map((v) => (
          <Link
            key={v.id}
            href={`/reportes?vista=${v.id}`}
            aria-current={vista === v.id ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm text-muted hover:text-navy",
              vista === v.id ? "border-navy font-medium text-navy" : "border-transparent",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {vista === "inventario" ? <IndicadoresInventario /> : <CantidadVendida filtro={normalizarFiltroVendidos(sp)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// UT-36: Visualizar indicadores de inventario
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// UT-44: Visualizar cantidad total vendida de productos
// ---------------------------------------------------------------------------

async function CantidadVendida({ filtro }: { filtro: FiltroVendidos }) {
  const [resumen, categorias] = await Promise.all([getCantidadVendida(filtro), getCategorias()]);
  const maximo = resumen.filas[0]?.unidades ?? 0;

  return (
    <>
      <Card className="p-4">
        <form method="get" action="/reportes" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="vista" value="vendidos" />
          <Field label="Desde" htmlFor="desde">
            <Input id="desde" name="desde" type="date" defaultValue={filtro.desde} />
          </Field>
          <Field label="Hasta" htmlFor="hasta">
            <Input id="hasta" name="hasta" type="date" defaultValue={filtro.hasta} />
          </Field>
          <Field label="Categoría" htmlFor="categoria">
            <Select id="categoria" name="categoria" defaultValue={filtro.idCategoria ?? ""} className="min-w-44">
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c.id_categoria} value={c.id_categoria}>
                  {c.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit">Aplicar</Button>
          <LinkButton href="/reportes?vista=vendidos" variant="secondary">
            Mes actual
          </LinkButton>
        </form>
      </Card>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Unidades vendidas"
          value={formatNumber(resumen.totalUnidades)}
          note={`Del ${fechaCorta(filtro.desde)} al ${fechaCorta(filtro.hasta)}`}
          icon={<ShoppingCart className="size-4" />}
        />
        <KpiCard
          label="Productos distintos vendidos"
          value={formatNumber(resumen.filas.length)}
          icon={<Boxes className="size-4" />}
        />
        <KpiCard
          label="Ventas (comprobantes)"
          value={formatNumber(resumen.totalVentas)}
          note={`Ingresos ${formatSoles(resumen.totalIngresos)}`}
          icon={<Receipt className="size-4" />}
        />
      </div>

      <Card className="mt-6">
        <CardHeader title="Cantidad vendida por producto" />
        <p className="border-b border-border px-5 py-2 text-xs text-muted">
          No incluye ventas anuladas. Ordenado de mayor a menor cantidad.
        </p>
        {resumen.filas.length === 0 ? (
          <div className="p-5">
            <Alert tone="info">No hay ventas registradas en el periodo seleccionado.</Alert>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">#</th>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 font-medium">Categoría</th>
                  <th className="px-5 py-3 font-medium">Cantidad vendida</th>
                  <th className="px-5 py-3 text-right font-medium">Ventas</th>
                  <th className="px-5 py-3 text-right font-medium">Ingresos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {resumen.filas.map((f, i) => (
                  <tr key={f.id_producto} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-muted">{i + 1}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {f.nombre} <span className="text-muted">{f.capacidad}</span>
                    </td>
                    <td className="px-5 py-3 text-muted">{f.categoria}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="w-12 text-right font-mono">{formatNumber(f.unidades)}</span>
                        <span className="h-2 flex-1 rounded-full bg-slate-100" aria-hidden>
                          <span
                            className="block h-2 rounded-full bg-brand"
                            style={{ width: `${maximo ? (f.unidades / maximo) * 100 : 0}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-mono">{formatNumber(f.ventas)}</td>
                    <td className="px-5 py-3 text-right font-mono">{formatSoles(f.ingresos)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border bg-slate-50 font-medium">
                <tr>
                  <td className="px-5 py-3" colSpan={3}>Total</td>
                  <td className="px-5 py-3 font-mono">{formatNumber(resumen.totalUnidades)} unidades</td>
                  <td className="px-5 py-3 text-right font-mono">{formatNumber(resumen.totalVentas)}</td>
                  <td className="px-5 py-3 text-right font-mono">{formatSoles(resumen.totalIngresos)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function fechaCorta(dia: string) {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
}
