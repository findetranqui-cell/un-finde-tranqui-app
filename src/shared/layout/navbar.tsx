"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogOut, Menu, Wine, X } from "lucide-react";
import { cn } from "@/shared/utils";
import { cerrarSesion } from "@/modules/inventario/inventario.actions";
import {
  etiquetaRol,
  rutaInicialParaRol,
  tienePermiso,
  type Permiso,
} from "@/modules/auth/permisos";

const modulos: ReadonlyArray<{
  href: string;
  label: string;
  permiso: Permiso;
  visible?: boolean;
}> = [
  { href: "/dashboard", label: "Dashboard", permiso: "dashboard:ver" },
  { href: "/productos", label: "Productos", permiso: "productos:ver" },
  { href: "/categorias", label: "Categorías", permiso: "categorias:gestionar" },
  { href: "/proveedores", label: "Proveedores", permiso: "proveedores:gestionar" },
  { href: "/entradas", label: "Compras", permiso: "compras:ver" },
  { href: "/ventas", label: "Ventas", permiso: "ventas:ver" },
  { href: "/movimientos", label: "Kardex", permiso: "kardex:ver" },
  { href: "/inventario", label: "Inventario", permiso: "inventario:gestionar" },
  // Se conservan las rutas, pero estos módulos quedan ocultos temporalmente.
  { href: "/reportes", label: "Reportes", permiso: "reportes:ver", visible: false },
  { href: "/usuarios", label: "Usuarios", permiso: "usuarios:gestionar", visible: false },
];

export function Navbar({ usuario }: { usuario: { nombre: string; rol: string } }) {
  const pathname = usePathname();
  const [abierto, setAbierto] = useState(false);

  const modulosVisibles = modulos.filter(
    (modulo) => modulo.visible !== false && tienePermiso(usuario.rol, modulo.permiso),
  );
  const rutaInicio = rutaInicialParaRol(usuario.rol);
  const rolVisible = etiquetaRol(usuario.rol);

  const activo = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <header className="sticky top-0 z-30 bg-navy text-white shadow">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href={rutaInicio} className="flex shrink-0 items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-full bg-white/10">
            <Wine className="size-4" aria-hidden />
          </span>
          Un Finde Tranqui
        </Link>

        <nav className="hidden flex-1 items-center gap-1 overflow-x-auto lg:flex" aria-label="Módulos">
          {modulosVisibles.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              aria-current={activo(m.href) ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-[13px] text-white/75 transition-colors hover:bg-white/10 hover:text-white",
                activo(m.href) && "bg-white font-medium text-navy hover:bg-white hover:text-navy",
              )}
            >
              {m.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-3 lg:flex">
          <div className="text-right leading-tight">
            <p className="text-[13px] font-medium">{usuario.nombre}</p>
            <p className="text-[11px] text-white/60">{rolVisible}</p>
          </div>
          <form action={cerrarSesion}>
            <button
              type="submit"
              className="rounded-md p-2 text-white/70 hover:bg-white/10 hover:text-white"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>

        <button
          className="ml-auto rounded-md p-2 hover:bg-white/10 lg:hidden"
          onClick={() => setAbierto((v) => !v)}
          aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={abierto}
        >
          {abierto ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {abierto && (
        <nav className="border-t border-white/10 px-4 pb-3 lg:hidden" aria-label="Módulos">
          <div className="border-b border-white/10 px-3 py-2 text-xs text-white/70">
            <span className="font-medium text-white">{usuario.nombre}</span> · {rolVisible}
          </div>
          {modulosVisibles.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              onClick={() => setAbierto(false)}
              className={cn(
                "block rounded-md px-3 py-2 text-sm text-white/80 hover:bg-white/10",
                activo(m.href) && "bg-white/15 font-medium text-white",
              )}
            >
              {m.label}
            </Link>
          ))}
          <form action={cerrarSesion}>
            <button type="submit" className="mt-1 block w-full rounded-md px-3 py-2 text-left text-sm text-white/60 hover:bg-white/10">
              Cerrar sesión
            </button>
          </form>
        </nav>
      )}
    </header>
  );
}