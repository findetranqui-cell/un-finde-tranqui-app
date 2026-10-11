import type { Metadata } from "next";
import { getCategorias, getProductos } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriasTable } from "@/components/categorias/categorias-table";
import { NuevaCategoriaModal } from "@/components/categorias/nueva-categoria-modal";

export const metadata: Metadata = { title: "Categorías" };

// UT-10: Consultar categorías
export default async function CategoriasPage() {
  const [categorias, productos] = await Promise.all([getCategorias(), getProductos()]);

  const conteo = new Map<number, number>();
  for (const p of productos) conteo.set(p.id_categoria, (conteo.get(p.id_categoria) ?? 0) + 1);
  const filas = categorias.map((c) => ({ ...c, productos: conteo.get(c.id_categoria) ?? 0 }));
  const activas = categorias.filter((c) => c.estado === "activo").length;

  return (
    <>
      <PageHeader
        title="Categorías"
        subtitle={`${categorias.length} categorías registradas · ${activas} activas`}
        action={
          <NuevaCategoriaModal />
        }
      />
      <CategoriasTable categorias={filas} />
    </>
  );
}
