import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getProveedoresTodos } from "@/lib/proveedores";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { ProveedoresTable } from "@/components/proveedores/proveedores-table";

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
          <LinkButton href="/proveedores/nuevo">
            <Plus className="size-4" /> Nuevo proveedor
          </LinkButton>
        }
      />
      <ProveedoresTable proveedores={proveedores} />
    </>
  );
}
