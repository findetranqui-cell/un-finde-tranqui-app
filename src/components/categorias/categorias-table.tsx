"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { toast } from "sonner";
import type { Categoria } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { EstadoPill } from "@/components/ui/stock-pill";
import { EditarCategoriaModal } from "./editar-categoria-modal";

const POR_PAGINA = 8;

export type CategoriaConConteo = Categoria & { productos: number };
type Columna = "id_categoria" | "nombre" | "productos";

export function CategoriasTable({ categorias }: { categorias: CategoriaConConteo[] }) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: "id_categoria", asc: true });
  const [pagina, setPagina] = useState(1);
  const [procesando, setProcesando] = useState<number | null>(null);
  const [idCategoriaEditando, setIdCategoriaEditando] = useState<number | null>(null);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return categorias
      .filter((c) => !q || c.nombre.toLowerCase().includes(q) || (c.descripcion ?? "").toLowerCase().includes(q))
      .filter((c) => estado === "todos" || c.estado === estado)
      .sort((a, b) => {
        const va = a[orden.col];
        const vb = b[orden.col];
        const r = typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "es");
        return orden.asc ? r : -r;
      });
  }, [categorias, busqueda, estado, orden]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  function ordenarPor(col: Columna) {
    setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  }

  // UT-13: activar / desactivar
  async function cambiarEstado(c: CategoriaConConteo) {
    const nuevo = c.estado === "activo" ? "inactivo" : "activo";
    if (
      nuevo === "inactivo" &&
      c.productos > 0 &&
      !window.confirm(
        `"${c.nombre}" tiene ${c.productos} producto(s). Al desactivarla ya no aparecerá al registrar productos nuevos. ¿Continuar?`,
      )
    ) {
      return;
    }

    setProcesando(c.id_categoria);
    try {
      const res = await fetch(`/api/categorias/${c.id_categoria}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: nuevo }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("No se pudo cambiar el estado", {
          description: json.error ?? `Error ${res.status} al cambiar el estado`,
        });
        return;
      }
      toast.success(nuevo === "activo" ? "Categoría activada" : "Categoría desactivada", {
        description: c.nombre,
      });
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    } finally {
      setProcesando(null);
    }
  }

  // UT-297: dar de baja (eliminar) solo si no tiene productos asociados
  async function darDeBaja(c: CategoriaConConteo) {
    if (c.productos > 0) {
      toast.warning(
        `No se puede dar de baja "${c.nombre}": tiene ${c.productos} producto(s) asociados. Puedes desactivarla.`,
      );
      return;
    }
    if (!window.confirm(`¿Dar de baja la categoría "${c.nombre}"? Esta acción no se puede deshacer.`)) return;

    setProcesando(c.id_categoria);
    try {
      const res = await fetch(`/api/categorias/${c.id_categoria}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error ?? `Error ${res.status} al dar de baja la categoría`);
        return;
      }
      toast.success(json.mensaje ?? "Categoría dada de baja");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    } finally {
      setProcesando(null);
    }
  }

  const encabezado = (col: Columna, label: string, alinearDerecha = false) => {
    const Icono = orden.col !== col ? ArrowUpDown : orden.asc ? ArrowUp : ArrowDown;
    return (
      <th className={cn("px-4 py-3 font-medium", alinearDerecha && "text-right")}>
        <button
          onClick={() => ordenarPor(col)}
          className={cn("inline-flex items-center gap-1 uppercase hover:text-navy", orden.col === col && "text-navy")}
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
            placeholder="Buscar por nombre o descripción…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            aria-label="Buscar categorías"
          />
        </div>
        <Select
          className="w-auto min-w-36"
          value={estado}
          onChange={(e) => { setEstado(e.target.value); setPagina(1); }}
          aria-label="Filtrar por estado"
        >
          <option value="todos">Estado: Todos</option>
          <option value="activo">Activas</option>
          <option value="inactivo">Inactivas</option>
        </Select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
            <tr>
              {encabezado("id_categoria", "ID")}
              {encabezado("nombre", "Categoría")}
              <th className="px-4 py-3 font-medium uppercase">Descripción</th>
              {encabezado("productos", "Productos", true)}
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  No se encontraron categorías con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((c) => (
              <tr key={c.id_categoria} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-muted">{c.id_categoria}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{c.nombre}</td>
                <td className="px-4 py-3 text-muted">{c.descripcion || "—"}</td>
                <td className="px-4 py-3 text-right font-mono">{c.productos}</td>
                <td className="px-4 py-3"><EstadoPill estado={c.estado} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setIdCategoriaEditando(c.id_categoria)}
                    className="text-brand hover:text-brand-hover hover:underline"
                  >
                    Editar
                  </button>
                  <span className="mx-2 text-border">|</span>
                  <button
                    onClick={() => cambiarEstado(c)}
                    disabled={procesando === c.id_categoria}
                    className={cn(
                      "hover:underline disabled:opacity-50",
                      c.estado === "activo" ? "text-danger" : "text-brand hover:text-brand-hover",
                    )}
                  >
                    {procesando === c.id_categoria ? "…" : c.estado === "activo" ? "Desactivar" : "Activar"}
                  </button>
                  <span className="mx-2 text-border">|</span>
                  <button
                    type="button"
                    onClick={() => darDeBaja(c)}
                    disabled={procesando === c.id_categoria}
                    title={c.productos > 0 ? "Tiene productos asociados: solo se puede desactivar" : undefined}
                    className={cn(
                      "text-danger hover:underline disabled:opacity-50",
                      c.productos > 0 && "opacity-60",
                    )}
                  >
                    Dar de baja
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtradas.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtradas.length)} de ${filtradas.length} categorías`}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>
            Anterior
          </Button>
          {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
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
          <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === totalPaginas} onClick={() => setPagina(paginaActual + 1)}>
            Siguiente
          </Button>
        </div>
      </div>
      <EditarCategoriaModal
        idCategoria={idCategoriaEditando}
        onClose={() => setIdCategoriaEditando(null)}
        onGuardado={() => {
          setIdCategoriaEditando(null);
          router.refresh();
        }}
      />
    </Card>
  );
}
