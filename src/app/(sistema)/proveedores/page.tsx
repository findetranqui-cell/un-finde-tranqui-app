import type { Metadata } from "next";
import { getProveedoresTodos } from "@/lib/proveedores";
import { PageHeader } from "@/components/ui/page-header";
import { ProveedoresTable } from "@/components/proveedores/proveedores-table";
import { NuevoProveedorModal } from "@/components/proveedores/nuevo-proveedor-modal";

export const metadata: Metadata = { title: "Proveedores" };

// Consultar proveedores
export default async function ProveedoresPage() {
  const proveedores = await getProveedoresTodos();
  const activos = proveedores.filter((p) => p.estado === "activo").length;

  return (
    <>
      <PageHeader
        title="Proveedores"
        subtitle={`${proveedores.length} proveedores registrados · ${activos} activos`}
        action={
          <NuevoProveedorModal />
        }
      />
      <ProveedoresTable proveedores={proveedores} />
    </>
  );
}
