import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { getUsuarioActual } from "@/lib/data";
import { supabaseConfigurado } from "@/lib/supabase/config";

/**
 * Layout de todas las pantallas internas (las que llevan barra de navegación).
 * La carpeta (sistema) es un "route group": no aparece en la URL.
 */
export default async function SistemaLayout({ children }: { children: React.ReactNode }) {
  const usuario = await getUsuarioActual();

  // UT-8: hay sesión pero el usuario no tiene perfil activo (o fue
  // desactivado mientras estaba conectado) → se cierra la sesión.
  if (supabaseConfigurado && usuario.id_usuario === null) {
    redirect("/auth/salir?motivo=no-habilitado");
  }

  return (
    <>
      <Navbar usuario={usuario} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}
