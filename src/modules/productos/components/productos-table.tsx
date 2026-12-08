"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from "lucide-react";
import type { Categoria } from "@/modules/categorias/categorias.types";
import type { ProductoConCategoria } from "@/modules/productos/productos.types";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";
import { cn, formatSoles, nivelStock } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Input, Select } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { EstadoPill } from "@/shared/ui/stock-pill";
import { StatusPill } from "@/shared/ui/status-pill";
import { toast } from "sonner";
import { EditarProductoModal } from "./editar-producto-modal";
import { CambiarEstadoProductoButton } from "./cambiar-estado-producto-button";
import { LimpiezaRegistrosButton } from "@/modules/limpieza-registros/components/limpieza-registros-button";

const POR_PAGINA = 8;

type Columna = "id_producto" | "nombre" | "marca" | "categoria" | "proveedor" | "stock_actual" | "precio_venta";

export function ProductosTable({
  productos,
  totalInicial,
  categorias,
  proveedores,
  puedeGestionar = true,
  puedeEstado = false,
  puedeLimpiar = true,
  mostrarProveedor = true,
}: {
  productos: ProductoConCategoria[];
  totalInicial: number;
  categorias: Categoria[];
  proveedores: Proveedor[];
  puedeGestionar?: boolean;
  /**
   * Baja/reactivación (permiso productos:estado, solo administradores).
   * Separado de puedeGestionar (crear/editar): el almacenero edita pero no
   * cambia estados. Default false a propósito: si un consumidor nuevo no lo
   * declara, el control de estado queda oculto (fail-safe).
   */
  puedeEstado?: boolean;
  puedeLimpiar?: boolean;
  mostrarProveedor?: boolean;
}) {
  const [productosPagina, setProductosPagina] = useState(productos);
  const [total, setTotal] = useState(totalInicial);
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("todas");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: "id_producto", asc: true });
  const [pagina, setPagina] = useState(1);
  const [recarga, setRecarga] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [idProductoEditando, setIdProductoEditando] = useState<number | null>(null);

  useEffect(() => {
    const control = new AbortController();
    const parametros = new URLSearchParams({ pagina: String(pagina), limite: String(POR_PAGINA) });
    if (busqueda.trim()) parametros.set("busqueda", busqueda.trim());
    if (categoria !== "todas") parametros.set("id_categoria", categoria);
    if (estado !== "todos") parametros.set("estado", estado);

    async function cargar() {
      setCargando(true);
      try {
        const respuesta = await fetch(`/api/productos?${parametros}`, { signal: control.signal });
        const json: { data?: ProductoConCategoria[]; paginacion?: { total?: number }; error?: string } = await respuesta.json();
        if (!respuesta.ok) throw new Error(json.error ?? "No se pudo consultar productos");
        setProductosPagina(Array.isArray(json.data) ? json.data : []);
        setTotal(json.paginacion?.total ?? 0);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          toast.error((error as Error).message || "No se pudo consultar productos");
        }
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    }
    void cargar();
    return () => control.abort();
  }, [busqueda, categoria, estado, pagina, recarga]);

  const ordenados = useMemo(() => {
    return [...productosPagina].sort((a, b) => {
      const va = a[orden.col];
      const vb = b[orden.col];
      const r = typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), "es");
      return orden.asc ? r : -r;
    });
  }, [productosPagina, orden]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const hayAcciones = puedeGestionar || puedeEstado;
  const columnas = 8 + (mostrarProveedor ? 1 : 0) + (hayAcciones ? 1 : 0);

  function ordenarPor(col: Columna) {
    setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  }

  function exportarCSV() {
    const cabecera = ["ID", "Producto", "Marca", "Capacidad", "Categoría"];
    if (mostrarProveedor) cabecera.push("Proveedor");
    cabecera.push("Stock", "Mínimo", "P. venta", "Estado");
    const filas = [
      cabecera,
      ...ordenados.map((p) => {
        const fila: (string | number)[] = [p.id_producto, p.nombre, p.marca, p.capacidad, p.categoria];
        if (mostrarProveedor) fila.push(p.proveedor ?? "—");
        fila.push(p.stock_actual, p.stock_minimo, p.precio_venta.toFixed(2), p.estado);
        return fila;
      }),
    ];
    const csv = filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "productos.csv";
    a.click();
    URL.revokeObjectURL(url);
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
            placeholder="Buscar por nombre o marca…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            aria-label="Buscar productos"
          />
        </div>
        <Select
          className="w-auto min-w-44"
          value={categoria}
          onChange={(e) => { setCategoria(e.target.value); setPagina(1); }}
          aria-label="Filtrar por categoría"
        >
          <option value="todas">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>
          ))}
        </Select>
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
        <Button variant="secondary" onClick={exportarCSV}>
          <Download className="size-4" /> Exportar
        </Button>
        {puedeLimpiar && (
          <LimpiezaRegistrosButton
            tipo="producto"
            onSuccess={() => { setPagina(1); setRecarga((valor) => valor + 1); }}
          />
        )}
      </div>

      <div className="overflow-x-auto" aria-busy={cargando}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
            <tr>
              {encabezado("id_producto", "ID")}
              {encabezado("nombre", "Producto")}
              {encabezado("marca", "Marca")}
              <th className="px-4 py-3 font-medium uppercase">Capacidad</th>
              {encabezado("categoria", "Categoría")}
              {mostrarProveedor && encabezado("proveedor", "Proveedor")}
              {encabezado("stock_actual", "Stock / Mín", true)}
              {encabezado("precio_venta", "P. venta", true)}
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              {hayAcciones && <th className="px-4 py-3 text-right font-medium uppercase">Acciones</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {ordenados.length === 0 && (
              <tr>
                <td colSpan={columnas} className="px-4 py-10 text-center text-muted">
                  No se encontraron productos con esos filtros.
                </td>
              </tr>
            )}
            {ordenados.map((p) => {
              const nivel = nivelStock(p.stock_actual, p.stock_minimo);
              return (
                <tr key={p.id_producto} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-muted">{p.id_producto}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{p.nombre}</td>
                  <td className="px-4 py-3">{p.marca}</td>
                  <td className="px-4 py-3 text-muted">{p.capacidad}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone="info">{p.categoria}</StatusPill>
                  </td>
                  {mostrarProveedor && <td className="px-4 py-3 text-muted">{p.proveedor ?? "—"}</td>}
                  <td
                    className={cn(
                      "px-4 py-3 text-right font-mono",
                      nivel === "critico" && "font-semibold text-danger",
                      nivel === "bajo" && "font-semibold text-warning",
                    )}
                    title={nivel !== "ok" ? "Stock en o por debajo del mínimo" : undefined}
                  >
                    {p.stock_actual} / {p.stock_minimo}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{formatSoles(p.precio_venta)}</td>
                  <td className="px-4 py-3"><EstadoPill estado={p.estado} /></td>
                  {hayAcciones && (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {puedeGestionar && (
                        <button
                          type="button"
                          onClick={() => setIdProductoEditando(p.id_producto)}
                          className="text-brand hover:text-brand-hover hover:underline"
                        >
                          Editar
                        </button>
                      )}
                      {puedeGestionar && puedeEstado && <span className="mx-2 text-border">|</span>}
                      {puedeEstado && (
                        <CambiarEstadoProductoButton
                          idProducto={p.id_producto}
                          nombre={p.nombre}
                          estado={p.estado}
                          onSuccess={() => { setPagina(1); setRecarga((valor) => valor + 1); }}
                        />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {cargando
            ? "Actualizando resultados…"
            : total === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, total)} de ${total} productos`}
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

      {puedeGestionar && (
        <EditarProductoModal
          idProducto={idProductoEditando}
          categorias={categorias}
          proveedores={proveedores}
          onClose={() => setIdProductoEditando(null)}
          onGuardado={() => {
            setIdProductoEditando(null);
            setRecarga((valor) => valor + 1);
          }}
        />
      )}
    </Card>
  );
}