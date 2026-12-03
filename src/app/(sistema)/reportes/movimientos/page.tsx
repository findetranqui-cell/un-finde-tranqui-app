import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft, ArrowDownToLine, ArrowUpFromLine, Boxes, ListOrdered } from "lucide-react";
import { getProductos } from "@/modules/productos/productos.queries";
import { getReporteMovimientos, hayFiltros, leerFiltros, MAX_FILAS_REPORTE } from "@/modules/reportes/reportes.service";
import { formatNumber } from "@/shared/utils";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { KpiCard } from "@/shared/ui/kpi-card";
import { Alert } from "@/shared/ui/alert";
import { FiltrosMovimientos } from "@/modules/reportes/components/filtros-movimientos";
import { MovimientosReporteTable } from "@/modules/reportes/components/movimientos-reporte-table";

export const metadata: Metadata = { title: "Reporte de movimientos" };

const fmtDia = (d: string) => d.split("-").reverse().join("/");

/** HU: reporte de movimientos de inventario (trazabilidad de entradas y salidas). */
export default async function ReporteMovimientosPage({ searchParams }: PageProps<"/reportes/movimientos">) {
  await requerirAccesoPagina("reportes:ver");
  const { filtros, error } = leerFiltros(await searchParams);
  const [productos, reporte] = await Promise.all([
    getProductos(),
    error ? null : getReporteMovimientos(filtros),
  ]);

  const producto = filtros.producto ? productos.find((p) => p.id_producto === filtros.producto) : undefined;
  // Stock de hoy: del producto filtrado, o la suma de todos los productos activos (igual que el dashboard)
  const disponibles = producto
    ? producto.stock_actual
    : productos.filter((p) => p.estado === "activo").reduce((s, p) => s + p.stock_actual, 0);
  const criterios = [
    producto ? `${producto.nombre} ${producto.capacidad}` : "Todos los productos",
    filtros.tipo === "entrada" ? "Solo entradas" : filtros.tipo === "salida" ? "Solo salidas" : "Entradas y salidas",
    filtros.desde || filtros.hasta
      ? `${filtros.desde ? fmtDia(filtros.desde) : "inicio"} – ${filtros.hasta ? fmtDia(filtros.hasta) : "hoy"}`
      : "Todo el historial",
  ];

  return (
    <>
      <PageHeader
        title="Reporte de movimientos de inventario"
        subtitle="Trazabilidad de entradas y salidas de stock"
        action={
          <LinkButton href="/reportes" variant="secondary">
            <ArrowLeft className="size-4" /> Reportes
          </LinkButton>
        }
      />

      <Card>
        <CardHeader title="Filtros del reporte" />
        <FiltrosMovimientos
          key={JSON.stringify(filtros)}
          productos={productos}
          inicial={{
            producto: filtros.producto ? String(filtros.producto) : "",
            tipo: filtros.tipo ?? "",
            desde: filtros.desde ?? "",
            hasta: filtros.hasta ?? "",
          }}
        />
      </Card>

      {error && (
        <div className="mt-6">
          <Alert tone="warning" title="No se pudo generar el reporte">{error}</Alert>
        </div>
      )}

      {reporte && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Movimientos" value={formatNumber(reporte.resumen.movimientos)} note={`${reporte.resumen.productos} producto(s)`} icon={<ListOrdered className="size-4" />} />
            <KpiCard label="Unidades que entraron" value={formatNumber(reporte.resumen.entradas)} note="Entradas" tone="success" icon={<ArrowDownToLine className="size-4" />} />
            <KpiCard label="Unidades que salieron" value={formatNumber(reporte.resumen.salidas)} note="Salidas" icon={<ArrowUpFromLine className="size-4" />} />
            <KpiCard
              label="Unidades disponibles"
              value={formatNumber(disponibles)}
              note={producto ? "Stock actual del producto" : "Stock actual de todos los productos"}
              icon={<Boxes className="size-4" />}
            />
          </div>

          {reporte.truncado && (
            <div className="mt-6">
              <Alert tone="warning" title="Reporte recortado">
                Se muestran los {formatNumber(MAX_FILAS_REPORTE)} movimientos más recientes. Usa los filtros para acotar el periodo.
              </Alert>
            </div>
          )}

          <Card className="mt-6">
            <CardHeader
              title={hayFiltros(filtros) ? "Movimientos filtrados" : "Todos los movimientos registrados"}
              action={<span className="text-xs text-muted">{criterios.join(" · ")}</span>}
            />
            <MovimientosReporteTable key={JSON.stringify(filtros)} filas={reporte.filas} />
          </Card>
        </>
      )}
    </>
  );
}
