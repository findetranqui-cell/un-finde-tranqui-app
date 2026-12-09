import type { Metadata } from "next";
import { getProveedoresTodos } from "@/modules/proveedores/proveedores.service";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { tienePermiso } from "@/modules/auth/permisos";
import { PageHeader } from "@/shared/ui/page-header";
import { ProveedoresTable } from "@/modules/proveedores/components/proveedores-table";
import { NuevoProveedorModal } from "@/modules/proveedores/components/nuevo-proveedor-modal";

export const metadata: Metadata = { title: "Proveedores" };

export default async function ProveedoresPage() {
  const usuario = await requerirAccesoPagina("proveedores:gestionar");
  // Ajuste de roles: crear proveedor y cambiar estado son solo de administradores.
  // El almacenero conserva la pantalla y la edición (proveedores:gestionar).
  const puedeCrear = tienePermiso(usuario.rol, "proveedores:crear");
  const puedeEstado = tienePermiso(usuario.rol, "proveedores:estado");
  const puedeLimpiar = tienePermiso(usuario.rol, "proveedores:limpiar");
  const proveedores = await getProveedoresTodos();
  const activos = proveedores.filter((p) => p.estado === "activo").length;

  return (
    <>
      <PageHeader
        title="Proveedores"
        subtitle={`${proveedores.length} proveedores registrados · ${activos} activos`}
        action={puedeCrear ? <NuevoProveedorModal /> : undefined}
      />
      <ProveedoresTable
        proveedores={proveedores}
        puedeLimpiar={puedeLimpiar}
        puedeEstado={puedeEstado}
      />
    </>
  );
}