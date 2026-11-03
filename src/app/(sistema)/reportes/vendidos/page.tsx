import type { Metadata } from "next";
import { ArrowLeft, Boxes, Receipt, ShoppingCart } from "lucide-react";
import { getCategorias } from "@/lib/data";
import { getCantidadVendida, normalizarFiltroVendidos, type FiltroVendidos } from "@/lib/reportes-inventario";
import { formatNumber, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Cantidad vendida de productos" };

/** UT-44: Visualizar cantidad total vendida de productos. */
export default async function CantidadVendidaPage({ searchParams }: PageProps<"/reportes/vendidos">) {
  const filtro = normalizarFiltroVendidos(await searchParams);
  return (
    <>
      <PageHeader
        title="Cantidad vendida de productos"
        subtitle="Unidades vendidas por producto en un periodo"
        action={
          <LinkButton href="/reportes" variant="secondary">
            <ArrowLeft className="size-4" /> Reportes
          </LinkButton>
        }
      />
      <CantidadVendida filtro={filtro} />
    </>
  );
}

async function CantidadVendida({ filtro }: { filtro: FiltroVendidos }) {
  const [resumen, categorias] = await Promise.all([getCantidadVendida(filtro), getCategorias()]);
  const maximo = resumen.filas[0]?.unidades ?? 0;

  return (
    <>
      <Card className="p-4">
        <form method="get" action="/reportes/vendidos" className="flex flex-wrap items-end gap-3">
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
          <LinkButton href="/reportes/vendidos" variant="secondary">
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
