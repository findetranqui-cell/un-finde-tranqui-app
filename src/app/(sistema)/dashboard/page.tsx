import type { Metadata } from "next";
import { AlertTriangle, ArrowLeftRight, Bell, Boxes, RefreshCw } from "lucide-react";
import { getResumenDashboard, getUsuarioActual } from "@/lib/data";
import { formatNumber } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";
import { Card, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { StockPill } from "@/components/ui/stock-pill";
import { MovimientosChart } from "@/components/dashboard/movimientos-chart";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const [resumen, usuario] = await Promise.all([getResumenDashboard(), getUsuarioActual()]);

  return (
    <>
      <PageHeader
        title="Panel de Control"
        subtitle={`Hola, ${usuario.nombre} · Rol: ${usuario.rol}`}
        action={
          <LinkButton href="/dashboard" variant="secondary">
            <RefreshCw className="size-4" /> Actualizar
          </LinkButton>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Stock actual (total)"
          value={formatNumber(resumen.stockTotal)}
          note="Unidades en almacén"
          icon={<Boxes className="size-4" />}
        />
        <KpiCard
          label="Productos bajo stock mínimo"
          value={formatNumber(resumen.productosBajoMinimo)}
          note={resumen.productosBajoMinimo > 0 ? "Requieren reposición" : "Todo en orden"}
          tone={resumen.productosBajoMinimo > 0 ? "warning" : "success"}
          icon={<AlertTriangle className="size-4" />}
        />
        <KpiCard
          label="Movimientos últimos 30 días"
          value={formatNumber(resumen.movimientos30Dias)}
          note="Entradas y salidas"
          icon={<ArrowLeftRight className="size-4" />}
        />
        <KpiCard
          label="Alertas de stock activas"
          value={formatNumber(resumen.alertasActivas)}
          note={resumen.alertasActivas > 0 ? "Pendientes de atender" : "Sin alertas"}
          tone={resumen.alertasActivas > 0 ? "danger" : "success"}
          icon={<Bell className="size-4" />}
        />
      </div>

      <Card className="mt-6">
        <CardHeader title="Movimientos de inventario (últimos 14 días)" />
        <div className="p-5">
          <MovimientosChart data={resumen.movimientosPorDia} />
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader
          title="Productos con stock actual ≤ stock mínimo"
          icon={<AlertTriangle className="size-4 text-warning" />}
        />
        {resumen.productosReposicion.length === 0 ? (
          <p className="p-5 text-sm text-muted">No hay productos que requieran reposición.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Producto</th>
                  <th className="px-5 py-3 text-right font-medium">Stock actual</th>
                  <th className="px-5 py-3 text-right font-medium">Stock mínimo</th>
                  <th className="px-5 py-3 font-medium">Proveedor sugerido</th>
                  <th className="px-5 py-3 text-right font-medium">Cantidad sugerida</th>
                  <th className="px-5 py-3 text-right font-medium">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {resumen.productosReposicion.map((p) => (
                  <tr key={p.id_producto} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {p.nombre} <span className="text-muted">{p.capacidad}</span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono">{p.stock_actual}</td>
                    <td className="px-5 py-3 text-right font-mono text-muted">{p.stock_minimo}</td>
                    <td className="px-5 py-3">
                      <StockPill actual={p.stock_actual} minimo={p.stock_minimo} />
                    </td>
                    <td className="px-5 py-3">
                      {p.sugerencia_compra?.proveedor ?? <span className="text-muted">Seleccionar al comprar</span>}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">{p.cantidad_sugerida}</td>
                    <td className="px-5 py-3 text-right">
                      <LinkButton
                        variant="link"
                        href={(() => {
                          const params = new URLSearchParams({
                            producto: String(p.id_producto),
                            cantidad: String(p.cantidad_sugerida),
                          });
                          if (p.sugerencia_compra) {
                            params.set("proveedor", String(p.sugerencia_compra.id_proveedor));
                            params.set("precio_compra", p.sugerencia_compra.precio_compra.toFixed(2));
                          }
                          return `/entradas/nueva?${params.toString()}`;
                        })()}
                      >
                        Comprar
                      </LinkButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
