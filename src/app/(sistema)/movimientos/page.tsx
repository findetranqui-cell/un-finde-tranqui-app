import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { Boxes, CircleDollarSign, PackageSearch } from "lucide-react";
import { getProductosActivos } from "@/modules/productos/productos.queries";
import { getKardexProducto } from "@/modules/kardex/kardex.service";
import { formatNumber, formatSoles } from "@/shared/utils";
import { PageHeader } from "@/shared/ui/page-header";
import { KpiCard } from "@/shared/ui/kpi-card";
import { Alert } from "@/shared/ui/alert";
import { KardexFiltros } from "@/modules/kardex/components/kardex-filtros";
import { KardexTable } from "@/modules/kardex/components/kardex-table";
import { KardexExportButton } from "@/modules/kardex/components/kardex-export-button";
import type { ProductoAjuste } from "@/modules/inventario/components/producto-autocomplete";

export const metadata: Metadata = { title: "Kardex" };

export default async function KardexPage({ searchParams }: PageProps<"/movimientos">) {
  await requerirAccesoPagina("kardex:ver");
  const params = await searchParams;
  const productoId = Number(params.producto);
  const desde = typeof params.desde === "string" ? params.desde : undefined;
  const hasta = typeof params.hasta === "string" ? params.hasta : undefined;
  const productos = await getProductosActivos();
  const opciones: ProductoAjuste[] = productos.map((producto) => ({ id_producto: producto.id_producto, nombre: producto.nombre, capacidad: producto.capacidad, stock_teorico: producto.stock_actual, costo_unitario: producto.precio_venta, proveedores_count: 0 }));
  const productoInicial = opciones.find((producto) => producto.id_producto === productoId);
  const kardex = productoInicial ? await getKardexProducto(productoInicial.id_producto, desde, hasta) : null;
  const kardexCompleto = productoInicial && (desde || hasta) ? await getKardexProducto(productoInicial.id_producto) : kardex;
  const exportAction = productoInicial && kardex ? <KardexExportButton filasPeriodo={kardex.filas} filasHistorial={kardexCompleto?.filas ?? kardex.filas} producto={kardex.producto.nombre} capacidad={kardex.producto.capacidad} desde={desde} hasta={hasta} /> : undefined;

  return (
    <>
      <PageHeader title="Kardex" subtitle="Consulta histórica, física y valorizada de los movimientos de inventario" />
      <KardexFiltros productos={opciones} productoInicial={productoInicial} desdeInicial={desde} hastaInicial={hasta} exportAction={exportAction} />
      {!productoInicial && <div className="mt-6"><Alert tone="info" title="Selecciona un producto para comenzar">El Kardex se consulta producto por producto para mostrar el saldo físico y valorizado con trazabilidad.</Alert></div>}
      {productoInicial && kardex && <>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <KpiCard label="Producto consultado" value={productoInicial.nombre} note={productoInicial.capacidad} icon={<PackageSearch className="size-4" />} />
          <KpiCard label="Stock físico actual" value={formatNumber(kardex.producto.stock_actual)} note="Unidades disponibles" tone="success" icon={<Boxes className="size-4" />} />
          <KpiCard label="Valor del inventario" value={formatSoles(kardex.valor_inventario)} note={`Costo vigente: ${formatSoles(kardex.costo_actual)}`} icon={<CircleDollarSign className="size-4" />} />
        </div>
        <div className="mt-6"><KardexTable filas={kardex.filas} /></div>
      </>}
    </>
  );
}
