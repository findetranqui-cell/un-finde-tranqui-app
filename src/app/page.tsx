import { redirect } from "next/navigation";
import { getUsuarioActual } from "@/modules/auth/auth.queries";
import { esRolValido, rutaInicialParaRol } from "@/modules/auth/permisos";

export default async function Home() {
  const usuario = await getUsuarioActual();
  if (!esRolValido(usuario.rol)) {
    redirect(usuario.rol === "—" ? "/login" : "/login?error=cuenta_inactiva");
  }
  redirect(rutaInicialParaRol(usuario.rol));
}