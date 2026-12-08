import type { Metadata } from "next";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProductosPaginados } from "@/modules/productos/productos.queries";
import { getProveedoresTodos } from "@/modules/proveedores/proveedores.service";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { tienePermiso } from "@/modules/auth/permisos";
import { PageHeader } from "@/shared/ui/page-header";
import { ProductosTable } from "@/modules/productos/components/productos-table";

export const metadata: Metadata = { title: "Productos" };

export default async function ProductosPage() {
  const usuario = await requerirAccesoPagina("productos:ver");
  const puedeGestionar = tienePermiso(usuario.rol, "productos:gestionar");
  // Ajuste de roles: baja/reactivación solo administradores (productos:estado).
  const puedeEstado = tienePermiso(usuario.rol, "productos:estado");
  const puedeLimpiar = tienePermiso(usuario.rol, "productos:limpiar");
  const puedeVerProveedores = tienePermiso(usuario.rol, "proveedores:ver");

  const [resultado, categorias, proveedores] = await Promise.all([
    getProductosPaginados({
      pagina: 1,
      limite: 8,
      incluirProveedores: puedeVerProveedores,
    }),
    getCategorias(),
    puedeVerProveedores ? getProveedoresTodos() : Promise.resolve([]),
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
        puedeGestionar={puedeGestionar}
        puedeEstado={puedeEstado}
        puedeLimpiar={puedeLimpiar}
        mostrarProveedor={puedeVerProveedores}
      />
    </>
  );
}