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
  const puedeLimpiar = tienePermiso(usuario.rol, "proveedores:limpiar");
  const proveedores = await getProveedoresTodos();
  const activos = proveedores.filter((p) => p.estado === "activo").length;

  return (
    <>
      <PageHeader
        title="Proveedores"
        subtitle={`${proveedores.length} proveedores registrados · ${activos} activos`}
        action={<NuevoProveedorModal />}
      />
      <ProveedoresTable proveedores={proveedores} puedeLimpiar={puedeLimpiar} />
    </>
  );
}