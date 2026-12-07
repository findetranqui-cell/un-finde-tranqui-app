import { redirect } from "next/navigation";
import { Navbar } from "@/shared/layout/navbar";
import { getUsuarioActual } from "@/modules/auth/auth.queries";
import { esRolValido } from "@/modules/auth/permisos";

/**
 * Layout de todas las pantallas internas (las que llevan barra de navegación).
 * La carpeta (sistema) es un "route group": no aparece en la URL.
 */
export default async function SistemaLayout({ children }: { children: React.ReactNode }) {
  const usuario = await getUsuarioActual();
  if (!esRolValido(usuario.rol)) {
    redirect(usuario.rol === "—" ? "/login" : "/login?error=cuenta_inactiva");
  }

  return (
    <>
      <Navbar usuario={usuario} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}