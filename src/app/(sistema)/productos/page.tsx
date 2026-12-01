import type { Metadata } from "next";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProductosPaginados } from "@/modules/productos/productos.queries";
import { getProveedoresTodos } from "@/modules/proveedores/proveedores.service";
import { PageHeader } from "@/shared/ui/page-header";
import { ProductosTable } from "@/modules/productos/components/productos-table";

export const metadata: Metadata = { title: "Productos" };

// UT-15: Consultar información de productos
// UT-27: se cargan TODOS los proveedores (activos e inactivos) para que la
//        tabla de asociaciones del modal pueda mostrar los inactivos ya
//        asociados como opción deshabilitada (decisión 4b del plan).
export default async function ProductosPage() {
  const [resultado, categorias, proveedores] = await Promise.all([
    getProductosPaginados({ pagina: 1, limite: 8 }),
    getCategorias(),
    getProveedoresTodos(),
  ]);
  const categoriasActivas = categorias.filter((c) => c.estado === "activo");

  return (
    <>
      <PageHeader
        title="Productos"
        subtitle={`${resultado.total} productos registrados · ${categoriasActivas.length} categorías activas`}
      />
      <ProductosTable
        productos={resultado.data}
        totalInicial={resultado.total}
        categorias={categorias}
        proveedores={proveedores}
      />
    </>
  );
}
