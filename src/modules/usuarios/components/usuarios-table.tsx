"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import {
  ETIQUETA_ROL,
  ROLES_ASIGNABLES,
  type RolUsuario,
  type UsuarioRegistro,
} from "@/modules/usuarios/usuarios.types";
import { cn } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Input, Select } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { EstadoPill } from "@/shared/ui/stock-pill";
import { StatusPill, type PillTone } from "@/shared/ui/status-pill";
import { EditarUsuarioModal } from "./editar-usuario-modal";
import { CambiarEstadoUsuarioButton } from "./cambiar-estado-usuario-button";

const POR_PAGINA = 8;

type Columna = "nombre" | "email" | "rol";

const TONO_ROL: Record<RolUsuario, PillTone> = {
  administrador: "info",
  administrador_general: "info",
  vendedor: "success",
  almacenero: "warning",
};

export function UsuariosTable({
  usuarios,
  usuarioActualId,
}: {
  usuarios: UsuarioRegistro[];
  usuarioActualId: string | null;
}) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [rol, setRol] = useState("todos");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({
    col: "nombre",
    asc: true,
  });
  const [pagina, setPagina] = useState(1);
  const [idUsuarioEditando, setIdUsuarioEditando] = useState<string | null>(null);

  const hayAdminTecnico = useMemo(
    () => usuarios.some((u) => u.rol === "administrador"),
    [usuarios],
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return usuarios
      .filter(
        (u) =>
          !q ||
          u.nombre.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q),
      )
      .filter((u) => rol === "todos" || u.rol === rol)
      .filter((u) => estado === "todos" || u.estado === estado)
      .sort((a, b) => {
        const va = a[orden.col];
        const vb = b[orden.col];
        const r = String(va).localeCompare(String(vb), "es");
        return orden.asc ? r : -r;
      });
  }, [usuarios, busqueda, rol, estado, orden]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA,
  );

  function ordenarPor(col: Columna) {
    setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  }

  const encabezado = (col: Columna, label: string) => {
    const Icono = orden.col !== col ? ArrowUpDown : orden.asc ? ArrowUp : ArrowDown;
    return (
      <th className="px-4 py-3 font-medium">
        <button
          type="button"
          onClick={() => ordenarPor(col)}
          className={cn(
            "inline-flex items-center gap-1 uppercase hover:text-navy",
            orden.col === col && "text-navy",
          )}
        >
          {label}
          <Icono className="size-3" aria-hidden />
        </button>
      </th>
    );
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por nombre o correo…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setPagina(1);
            }}
            aria-label="Buscar usuarios"
          />
        </div>
        <Select
          className="w-auto min-w-44"
          value={rol}
          onChange={(e) => {
            setRol(e.target.value);
            setPagina(1);
          }}
          aria-label="Filtrar por rol"
        >
          <option value="todos">Todos los roles</option>
          {hayAdminTecnico && (
            <option value="administrador">{ETIQUETA_ROL.administrador}</option>
          )}
          {ROLES_ASIGNABLES.map((r) => (
            <option key={r} value={r}>
              {ETIQUETA_ROL[r]}
            </option>
          ))}
        </Select>
        <Select
          className="w-auto min-w-36"
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            setPagina(1);
          }}
          aria-label="Filtrar por estado"
        >
          <option value="todos">Estado: Todos</option>
          <option value="activo">Activos</option>
          <option value="inactivo">Inactivos</option>
        </Select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
            <tr>
              {encabezado("nombre", "Usuario")}
              {encabezado("email", "Correo")}
              {encabezado("rol", "Rol")}
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">
                  No se encontraron usuarios con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((u) => {
              const esCuentaPropia = u.id_usuario === usuarioActualId;
              return (
                <tr key={u.id_usuario} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {u.nombre}
                    {esCuentaPropia && (
                      <span className="ml-2 rounded bg-brand-tint px-1.5 py-0.5 text-[11px] font-medium text-brand">
                        Tú
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{u.email}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={TONO_ROL[u.rol]}>{ETIQUETA_ROL[u.rol]}</StatusPill>
                  </td>
                  <td className="px-4 py-3">
                    <EstadoPill estado={u.estado} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setIdUsuarioEditando(u.id_usuario)}
                      className="text-brand hover:text-brand-hover hover:underline"
                    >
                      Editar
                    </button>
                    <span className="mx-2 text-border">|</span>
                    <CambiarEstadoUsuarioButton
                      idUsuario={u.id_usuario}
                      nombre={u.nombre}
                      email={u.email}
                      rol={u.rol}
                      estado={u.estado}
                      esCuentaPropia={esCuentaPropia}
                      onSuccess={() => router.refresh()}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtrados.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(
                paginaActual * POR_PAGINA,
                filtrados.length,
              )} de ${filtrados.length} usuarios`}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            className="h-8 px-3"
            disabled={paginaActual === 1}
            onClick={() => setPagina(paginaActual - 1)}
          >
            Anterior
          </Button>
          {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPagina(n)}
              aria-current={n === paginaActual ? "page" : undefined}
              className={cn(
                "size-8 rounded-[6px] font-mono text-xs",
                n === paginaActual ? "bg-navy text-white" : "hover:bg-slate-100",
              )}
            >
              {n}
            </button>
          ))}
          <Button
            variant="secondary"
            className="h-8 px-3"
            disabled={paginaActual === totalPaginas}
            onClick={() => setPagina(paginaActual + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>

      <EditarUsuarioModal
        idUsuario={idUsuarioEditando}
        usuarioActualId={usuarioActualId}
        onClose={() => setIdUsuarioEditando(null)}
        onGuardado={() => {
          setIdUsuarioEditando(null);
          router.refresh();
        }}
      />
    </Card>
  );
}