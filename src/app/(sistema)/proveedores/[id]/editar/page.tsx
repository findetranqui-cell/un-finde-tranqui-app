import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { notFound } from "next/navigation";
import { getProveedor } from "@/modules/proveedores/proveedores.service";
import { PageHeader } from "@/shared/ui/page-header";
import { ProveedorForm } from "@/modules/proveedores/components/proveedor-form";

export const metadata: Metadata = { title: "Editar proveedor" };

// Modificar proveedor
export default async function EditarProveedorPage({ params }: { params: Promise<{ id: string }> }) {
  await requerirAccesoPagina("proveedores:gestionar");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const proveedor = await getProveedor(id);
  if (!proveedor) notFound();

  return (
    <>
      <PageHeader title="Editar proveedor" subtitle={proveedor.nombre} />
      <ProveedorForm
        idProveedor={id}
        proveedor={{
          nombre: proveedor.nombre,
          ruc: proveedor.ruc ?? "",
          direccion: proveedor.direccion ?? "",
          contacto: proveedor.contacto ?? "",
          telefono: proveedor.telefono ?? "",
          email: proveedor.email ?? "",
          estado: proveedor.estado,
        }}
      />
    </>
  );
}
