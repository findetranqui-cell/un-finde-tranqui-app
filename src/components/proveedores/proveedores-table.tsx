"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { toast } from "sonner";
import type { Proveedor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { EstadoPill } from "@/components/ui/stock-pill";
import { EditarProveedorModal } from "./editar-proveedor-modal";
import { EliminarProveedorButton } from "./eliminar-proveedor-button";

const POR_PAGINA = 8;

type Fila = Proveedor & { productos: number };
type Columna = "id_proveedor" | "nombre" | "productos";

export function ProveedoresTable({ proveedores }: { proveedores: Fila[] }) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: "id_proveedor", asc: true });
  const [pagina, setPagina] = useState(1);
  const [procesando, setProcesando] = useState<number | null>(null);
  const [idProveedorEditando, setIdProveedorEditando] = useState<number | null>(null);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return proveedores
      .filter(
        (p) =>
          !q ||
          [p.nombre, p.ruc, p.direccion, p.contacto, p.telefono, p.email].some((v) => (v ?? "").toLowerCase().includes(q)),
      )
      .filter((p) => estado === "todos" || p.estado === estado)
      .sort((a, b) => {
        const va = a[orden.col];
        const vb = b[orden.col];
        const r = typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "es");
        return orden.asc ? r : -r;
      });
  }, [proveedores, busqueda, estado, orden]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  function ordenarPor(col: Columna) {
    setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  }

  async function cambiarEstado(p: Fila) {
    const nuevo = p.estado === "activo" ? "inactivo" : "activo";
    if (
      nuevo === "inactivo" &&
      p.productos > 0 &&
      !window.confirm(
        `"${p.nombre}" surte ${p.productos} producto(s). Al desactivarlo ya no aparecerá al asociar proveedores a productos. ¿Continuar?`,
      )
    ) {
      return;
    }

    setProcesando(p.id_proveedor);
    try {
      const res = await fetch(`/api/proveedores/${p.id_proveedor}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado: nuevo }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error ?? `Error ${res.status} al cambiar el estado`);
        return;
      }
      toast.success(json.mensaje ?? "Estado actualizado");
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
            placeholder="Buscar por nombre, RUC, dirección o contacto…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            aria-label="Buscar proveedores"
          />
        </div>
        <Select
          className="w-auto min-w-36"
          value={estado}
          onChange={(e) => { setEstado(e.target.value); setPagina(1); }}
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
              {encabezado("id_proveedor", "ID")}
              {encabezado("nombre", "Proveedor")}
              <th className="px-4 py-3 font-medium uppercase">RUC</th>
              <th className="px-4 py-3 font-medium uppercase">Contacto</th>
              <th className="px-4 py-3 font-medium uppercase">Teléfono</th>
              <th className="px-4 py-3 font-medium uppercase">Correo</th>
              <th className="px-4 py-3 font-medium uppercase">Dirección</th>
              {encabezado("productos", "Productos", true)}
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted">
                  No se encontraron proveedores con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((p) => (
              <tr key={p.id_proveedor} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-muted">{p.id_proveedor}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{p.nombre}</td>
                <td className="px-4 py-3 font-mono text-muted">{p.ruc || "—"}</td>
                <td className="px-4 py-3">{p.contacto || "—"}</td>
                <td className="px-4 py-3 font-mono text-muted">{p.telefono || "—"}</td>
                <td className="px-4 py-3 text-muted">
                  {p.email ? (
                    <a href={`mailto:${p.email}`} className="hover:text-brand hover:underline">{p.email}</a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-muted">{p.direccion || "—"}</td>
                <td className="px-4 py-3 text-right font-mono">{p.productos}</td>
                <td className="px-4 py-3"><EstadoPill estado={p.estado} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setIdProveedorEditando(p.id_proveedor)}
                    className="text-brand hover:text-brand-hover hover:underline"
                  >
                    Editar
                  </button>
                  <span className="mx-2 text-border">|</span>
                  <button
                    onClick={() => cambiarEstado(p)}
                    disabled={procesando === p.id_proveedor}
                    className={cn(
                      "hover:underline disabled:opacity-50",
                      p.estado === "activo" ? "text-danger" : "text-brand hover:text-brand-hover",
                    )}
                  >
                    {procesando === p.id_proveedor ? "…" : p.estado === "activo" ? "Desactivar" : "Activar"}
                  </button>
                  <span className="mx-2 text-border">|</span>
                  <EliminarProveedorButton id={p.id_proveedor} nombre={p.nombre} productos={p.productos} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtrados.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtrados.length)} de ${filtrados.length} proveedores`}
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
      <EditarProveedorModal
        idProveedor={idProveedorEditando}
        onClose={() => setIdProveedorEditando(null)}
        onGuardado={() => {
          setIdProveedorEditando(null);
          router.refresh();
        }}
      />
    </Card>
  );
}
