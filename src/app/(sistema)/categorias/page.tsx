import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { tienePermiso } from "@/modules/auth/permisos";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProductos } from "@/modules/productos/productos.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { CategoriasTable } from "@/modules/categorias/components/categorias-table";
import { NuevaCategoriaModal } from "@/modules/categorias/components/nueva-categoria-modal";

export const metadata: Metadata = { title: "Categorías" };

// UT-10: Consultar categorías
export default async function CategoriasPage() {
  const usuario = await requerirAccesoPagina("categorias:gestionar");
  // Ajuste de roles: baja/reactivación solo administradores (categorias:estado).
  // El almacenero conserva crear y editar categorías.
  const puedeEstado = tienePermiso(usuario.rol, "categorias:estado");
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
        action={<NuevaCategoriaModal />}
      />
      <CategoriasTable categorias={filas} puedeEstado={puedeEstado} />
    </>
  );
}