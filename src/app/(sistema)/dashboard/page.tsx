import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CreditCard,
  Landmark,
  Package,
  PiggyBank,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Smartphone,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { getResumenDashboard, getUsuarioActual } from "@/lib/data";
import { getPanelDueno, type FormaPago } from "@/lib/panel";
import { cn, formatNumber, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { StockPill } from "@/components/ui/stock-pill";
import { VentasChart } from "@/components/dashboard/ventas-chart";
import { ProductosMasVendidos } from "@/components/dashboard/productos-mas-vendidos";
import { MovimientosChart } from "@/components/dashboard/movimientos-chart";

export const metadata: Metadata = { title: "Dashboard" };

const RANGOS = [7, 14, 30] as const;

const FORMAS: Record<FormaPago, { label: string; icon: React.ReactNode }> = {
  efectivo: { label: "Efectivo", icon: <Banknote className="size-4" /> },
  yape_plin: { label: "Yape / Plin", icon: <Smartphone className="size-4" /> },
  tarjeta: { label: "Tarjeta", icon: <CreditCard className="size-4" /> },
  transferencia: { label: "Transferencia", icon: <Landmark className="size-4" /> },
};

/** Variación % contra el mes anterior al mismo día. */
function Variacion({ actual, anterior, sufijo = "vs. mes anterior" }: { actual: number; anterior: number; sufijo?: string }) {
  if (anterior <= 0) {
    return <span className="text-muted">{actual > 0 ? "Sin datos del mes anterior" : "Aún sin ventas"}</span>;
  }
  const pct = ((actual - anterior) / anterior) * 100;
  const sube = pct >= 0;
  return (
    <span className={sube ? "text-success" : "text-danger"}>
      {sube ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% <span className="font-normal text-muted">{sufijo}</span>
    </span>
  );
}

function Tarjeta({
  label,
  value,
  icon,
  children,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <span className="text-slate-400">{icon}</span>
      </div>
      <p className="mt-2 font-mono text-2xl font-semibold text-navy">{value}</p>
      {children && <p className="mt-1 text-xs font-medium">{children}</p>}
    </Card>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>;
}) {
  const { dias: diasParam } = await searchParams;
  const dias = RANGOS.find((r) => String(r) === diasParam) ?? 14;
  const [panel, usuario, resumen] = await Promise.all([getPanelDueno(dias), getUsuarioActual(), getResumenDashboard()]);
  const { mes, inventario } = panel;
  const totalFormas = panel.porFormaPago.reduce((acc, f) => acc + f.total, 0);
  const ventasRango = panel.serie.reduce((acc, p) => acc + p.ventas, 0);
  const gananciaRango = panel.serie.reduce((acc, p) => acc + p.ganancia, 0);
  const compraReponerHref = (() => {
    const params = new URLSearchParams();
    for (const producto of panel.reponer) {
      params.append(
        "item",
        [
          producto.id_producto,
          Math.max(1, producto.sugerido),
          producto.precio_compra === null ? "" : producto.precio_compra.toFixed(2),
        ].join(":"),
      );
    }
    const proveedores = [...new Set(
      panel.reponer
        .map((producto) => producto.id_proveedor)
        .filter((id): id is number => id !== null),
    )];
    if (proveedores.length === 1 && proveedores[0]) {
      params.set("proveedor", String(proveedores[0]));
    }
    const query = params.toString();
    return query ? `/entradas/nueva?${query}` : "/entradas/nueva";
  })();
  const compraStockMinimoHref = (() => {
    const params = new URLSearchParams();
    for (const producto of resumen.productosReposicion) {
      params.append(
        "item",
        [
          producto.id_producto,
          Math.max(1, producto.cantidad_sugerida),
          producto.sugerencia_compra?.precio_compra.toFixed(2) ?? "",
        ].join(":"),
      );
    }
    const proveedores = [...new Set(
      resumen.productosReposicion
        .map((producto) => producto.sugerencia_compra?.id_proveedor)
        .filter((id): id is number => id !== undefined),
    )];
    if (proveedores.length === 1 && proveedores[0]) {
      params.set("proveedor", String(proveedores[0]));
    }
    const query = params.toString();
    return query ? `/entradas/nueva?${query}` : "/entradas/nueva";
  })();

  return (
    <>
      <PageHeader
        title="Panel de Control"
        subtitle={`Hola, ${usuario.nombre} · Resumen de ${mes.nombre}`}
        action={
          <LinkButton href={`/dashboard?dias=${dias}`} variant="secondary">
            <RefreshCw className="size-4" /> Actualizar
          </LinkButton>
        }
      />

      {mes.productosSinCosto > 0 && (
        <p className="mt-3 flex items-center gap-2 text-xs text-warning">
          <AlertTriangle className="size-3.5" />
          {mes.productosSinCosto} {mes.productosSinCosto === 1 ? "producto vendido no tiene" : "productos vendidos no tienen"} precio de
          compra registrado; su ganancia no se cuenta. Regístralo con una compra o en el producto.
        </p>
      )}

      {/* 2. Productos destacados y reposición */}
      {/* UT-247: ranking de más vendidos con acceso directo al generador de compra sugerida */}
      <div className="mt-6">
        <ProductosMasVendidos />
      </div>

      <Card className="mt-6">
        <CardHeader title="Productos con stock actual ≤ stock mínimo" icon={<AlertTriangle className="size-4 text-warning" />} />
        {resumen.productosReposicion.length === 0 ? (
          <p className="p-5 text-sm text-muted">No hay productos que requieran reposición.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col className="w-[30%]" />
                  <col className="w-[11%]" />
                  <col className="w-[11%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                  <col className="w-[10%]" />
                  <col className="w-[10%]" />
                </colgroup>
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3 font-medium">Producto</th>
                    <th className="px-3 py-3 text-right font-medium">Stock actual</th>
                    <th className="px-3 py-3 text-right font-medium">Stock mínimo</th>
                    <th className="px-3 py-3 font-medium">Estado</th>
                    <th className="px-3 py-3 font-medium">Proveedor sugerido</th>
                    <th className="px-3 py-3 text-right font-medium">Cantidad sugerida</th>
                    <th className="px-5 py-3 text-right font-medium">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {resumen.productosReposicion.map((p) => (
                    <tr key={p.id_producto} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {p.nombre} <span className="text-muted">{p.capacidad}</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">{p.stock_actual}</td>
                      <td className="px-3 py-3 text-right font-mono text-muted">{p.stock_minimo}</td>
                      <td className="px-3 py-3">
                        <StockPill actual={p.stock_actual} minimo={p.stock_minimo} />
                      </td>
                      <td className="px-3 py-3">
                        {p.sugerencia_compra?.proveedor ?? <span className="text-muted">Seleccionar al comprar</span>}
                      </td>
                      <td className="px-3 py-3 text-right font-mono">{p.cantidad_sugerida}</td>
                      <td className="px-5 py-3 text-right">
                        <LinkButton
                          variant="link"
                          href={(() => {
                            const params = new URLSearchParams({ producto: String(p.id_producto), cantidad: String(p.cantidad_sugerida) });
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px]">
              <p className="text-muted">
                {resumen.productosReposicion.length === 1
                  ? "1 producto requiere reposición."
                  : `${resumen.productosReposicion.length} productos requieren reposición.`}
              </p>
              <LinkButton href={compraStockMinimoHref} variant="primary" className="h-8">
                <ShoppingCart className="size-3.5" /> Registrar compra
              </LinkButton>
            </div>
          </>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Por reponer" icon={<AlertTriangle className="size-4 text-warning" />} />
        {panel.reponer.length === 0 ? (
          <p className="p-5 text-sm text-muted">Todo en orden: ningún producto está bajo el mínimo ni se acaba esta semana.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col className="w-[43%]" />
                  <col className="w-[11%]" />
                  <col className="w-[11%]" />
                  <col className="w-[9%]" />
                  <col className="w-[15%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3 font-medium">Producto</th>
                    <th className="px-3 py-3 text-right font-medium">Stock</th>
                    <th className="px-3 py-3 text-right font-medium">Alcanza</th>
                    <th className="px-3 py-3 text-right font-medium">Pedir</th>
                    <th className="px-5 py-3 font-medium">Proveedor</th>
                    <th className="px-5 py-3 text-right font-medium">P. compra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {panel.reponer.map((p) => (
                    <tr key={p.id_producto} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {p.nombre} <span className="text-muted">{p.capacidad}</span>
                      </td>
                      <td
                        className={cn(
                          "px-3 py-3 text-right font-mono",
                          p.stock_actual <= p.stock_minimo ? "text-danger" : "text-slate-900",
                        )}
                      >
                        {p.stock_actual}
                        <span className="text-muted">/{p.stock_minimo}</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-muted">
                        {p.diasRestantes === null ? "—" : p.diasRestantes === 0 ? "hoy" : `${p.diasRestantes} d`}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium">{p.sugerido}</td>
                      <td className="px-5 py-3">
                        {p.proveedor ?? <span className="text-muted">Sin proveedor</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-muted">
                        {p.precio_compra !== null ? formatSoles(p.precio_compra) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px]">
              <p className="text-muted">Productos bajo el mínimo o con reposición próxima.</p>
              <LinkButton href={compraReponerHref} variant="primary" className="h-8">
                <ShoppingCart className="size-3.5" />
                Registrar compra
              </LinkButton>
            </div>
          </>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader
          title={`Ventas y ganancia (últimos ${dias} días)`}
          action={
            <div className="flex rounded-md border border-border p-0.5 text-xs">
              {RANGOS.map((r) => (
                <Link
                  key={r}
                  href={`/dashboard?dias=${r}`}
                  scroll={false}
                  className={cn(
                    "rounded px-2.5 py-1 font-medium",
                    r === dias ? "bg-navy text-white" : "text-muted hover:bg-slate-100",
                  )}
                >
                  {r} días
                </Link>
              ))}
            </div>
          }
        />
        <div className="px-5 pt-4 text-sm text-muted">
          Total del periodo: <span className="font-mono font-medium text-navy">{formatSoles(ventasRango)}</span> en ventas ·{" "}
          <span className="font-mono font-medium text-success">{formatSoles(gananciaRango)}</span> de ganancia
        </div>
        <div className="p-5 pt-2">
          <VentasChart data={panel.serie} />
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Movimientos de inventario (unidades por día)" />
        <div className="p-5">
          <MovimientosChart data={resumen.movimientosPorDia} />
        </div>
      </Card>

      {/* 3. Top productos */}
      <div className="mt-6">
        <Card>
          <CardHeader title={`Top 5 productos por ganancia · ${mes.nombre}`} icon={<Trophy className="size-4 text-warning" />} />
          {panel.topProductos.length === 0 ? (
            <p className="p-5 text-sm text-muted">Todavía no hay ventas este mes.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3 font-medium">Producto</th>
                    <th className="px-3 py-3 text-right font-medium">Unid.</th>
                    <th className="px-3 py-3 text-right font-medium">Ventas</th>
                    <th className="px-3 py-3 text-right font-medium">Ganancia</th>
                    <th className="px-5 py-3 text-right font-medium">Margen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {panel.topProductos.map((p, i) => (
                    <tr key={p.id_producto} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <span className="mr-2 font-mono text-muted">{i + 1}</span>
                        {p.nombre} <span className="text-muted">{p.capacidad}</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">{p.unidades}</td>
                      <td className="px-3 py-3 text-right font-mono">{formatSoles(p.ingresos)}</td>
                      <td className="px-3 py-3 text-right font-mono text-success">{formatSoles(p.ganancia)}</td>
                      <td
                        className={cn(
                          "px-5 py-3 text-right font-mono",
                          p.margen === null ? "text-muted" : p.margen < 10 ? "text-danger" : "text-slate-900",
                        )}
                      >
                        {p.margen === null ? "sin costo" : `${p.margen.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* 4. Formas de pago y mermas */}
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={`Cobrado por forma de pago · ${mes.nombre}`} />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            {panel.porFormaPago.map((f) => {
              const pct = totalFormas > 0 ? (f.total / totalFormas) * 100 : 0;
              return (
                <div key={f.forma}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-700">
                      <span className="text-slate-400">{FORMAS[f.forma].icon}</span>
                      {FORMAS[f.forma].label}
                    </span>
                    <span className="font-mono font-medium text-navy">{formatSoles(f.total)}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {pct.toFixed(0)}% · {f.pedidos} {f.pedidos === 1 ? "pedido" : "pedidos"}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        <Tarjeta
          label={`Pérdidas por mermas · ${mes.nombre}`}
          value={formatSoles(mes.mermas)}
          icon={<AlertTriangle className="size-4" />}
        >
          {mes.mermas > 0 ? (
            <span className="text-danger">
              {mes.ganancia > 0 ? `${((mes.mermas / mes.ganancia) * 100).toFixed(1)}% de tu ganancia del mes` : "Producto roto, vencido o perdido"}
            </span>
          ) : (
            <span className="text-success">Sin mermas este mes</span>
          )}
        </Tarjeta>
      </div>

      {/* Resumen general al final del dashboard */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tarjeta label={`Ventas de ${mes.nombre}`} value={formatSoles(mes.ventas)} icon={<Receipt className="size-4" />}>
          <Variacion actual={mes.ventas} anterior={mes.ventasAnterior} />
        </Tarjeta>
        <Tarjeta label="Ganancia bruta" value={formatSoles(mes.ganancia)} icon={<PiggyBank className="size-4" />}>
          <Variacion actual={mes.ganancia} anterior={mes.gananciaAnterior} />
        </Tarjeta>
        <Tarjeta
          label="Margen"
          value={mes.margen === null ? "—" : `${mes.margen.toFixed(1)}%`}
          icon={<TrendingUp className="size-4" />}
        >
          {mes.margen === null ? (
            <span className="text-muted">Sin ventas con costo registrado</span>
          ) : mes.margenAnterior === null ? (
            <span className="text-muted">{mes.pedidos} pedidos · ticket {formatSoles(mes.ticketPromedio)}</span>
          ) : (
            <span className={mes.margen >= mes.margenAnterior ? "text-success" : "text-danger"}>
              {mes.margen >= mes.margenAnterior ? "▲" : "▼"} {Math.abs(mes.margen - mes.margenAnterior).toFixed(1)} pts{" "}
              <span className="font-normal text-muted">· ticket {formatSoles(mes.ticketPromedio)}</span>
            </span>
          )}
        </Tarjeta>
        <Tarjeta label="Valor del inventario" value={formatSoles(inventario.valorCosto)} icon={<Package className="size-4" />}>
          <span className="text-muted">
            {formatNumber(inventario.unidades)} u. · a precio de venta {formatSoles(inventario.valorVenta)}
          </span>
        </Tarjeta>
      </div>
    </>
  );
}
