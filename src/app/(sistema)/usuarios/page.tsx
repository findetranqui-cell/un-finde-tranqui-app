import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { getUsuarios } from "@/modules/usuarios/usuarios.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { NuevoUsuarioModal } from "@/modules/usuarios/components/nuevo-usuario-modal";
import { UsuariosTable } from "@/modules/usuarios/components/usuarios-table";

export const metadata: Metadata = { title: "Usuarios" };

export default async function UsuariosPage() {
  const actual = await requerirAccesoPagina("usuarios:gestionar");
  const usuarios = await getUsuarios();
  const activos = usuarios.filter((u) => u.estado === "activo").length;

  return (
    <>
      <PageHeader
        title="Usuarios"
        subtitle={`${usuarios.length} usuarios registrados · ${activos} activos`}
        action={<NuevoUsuarioModal />}
      />
      <UsuariosTable usuarios={usuarios} usuarioActualId={actual.id_usuario} />
    </>
  );
}