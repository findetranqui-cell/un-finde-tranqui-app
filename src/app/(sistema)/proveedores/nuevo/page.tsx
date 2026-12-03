import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { ProveedorForm } from "@/modules/proveedores/components/proveedor-form";

export const metadata: Metadata = { title: "Nuevo proveedor" };

// Registrar proveedor
export default async function NuevoProveedorPage() {
  await requerirAccesoPagina("proveedores:gestionar");
  return (
    <>
      <PageHeader title="Nuevo proveedor" subtitle="Registra un proveedor para asociarlo a tus productos" />
      <ProveedorForm />
    </>
  );
}
