import { Navbar } from "@/components/layout/navbar";
import { getUsuarioActual } from "@/lib/data";

/**
 * Layout de todas las pantallas internas (las que llevan barra de navegación).
 * La carpeta (sistema) es un "route group": no aparece en la URL.
 */
export default async function SistemaLayout({ children }: { children: React.ReactNode }) {
  const usuario = await getUsuarioActual();

  return (
    <>
      <Navbar usuario={usuario} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}
