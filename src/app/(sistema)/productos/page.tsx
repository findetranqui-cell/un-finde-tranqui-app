import type { Metadata } from "next";
import { getCategorias, getProductosPaginados, getProveedores } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { ProductosTable } from "@/components/productos/productos-table";

export const metadata: Metadata = { title: "Productos" };

// UT-15: Consultar información de productos
export default async function ProductosPage() {
  const [resultado, categorias, proveedores] = await Promise.all([
    getProductosPaginados({ pagina: 1, limite: 8 }),
    getCategorias(),
    getProveedores(),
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
