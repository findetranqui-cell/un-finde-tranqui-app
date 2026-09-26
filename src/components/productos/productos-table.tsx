"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from "lucide-react";
import type { Categoria, ProductoConCategoria } from "@/lib/types";
import { cn, formatSoles, nivelStock } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { EstadoPill } from "@/components/ui/stock-pill";
import { StatusPill } from "@/components/ui/status-pill";

const POR_PAGINA = 8;

type Columna = "id_producto" | "nombre" | "marca" | "categoria" | "stock_actual" | "precio_venta";

export function ProductosTable({
  productos,
  categorias,
}: {
  productos: ProductoConCategoria[];
  categorias: Categoria[];
}) {
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("todas");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: "id_producto", asc: true });
  const [pagina, setPagina] = useState(1);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return productos
      .filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.marca.toLowerCase().includes(q))
      .filter((p) => categoria === "todas" || String(p.id_categoria) === categoria)
      .filter((p) => estado === "todos" || p.estado === estado)
      .sort((a, b) => {
        const va = a[orden.col];
        const vb = b[orden.col];
        const r = typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "es");
        return orden.asc ? r : -r;
      });
  }, [productos, busqueda, categoria, estado, orden]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  function ordenarPor(col: Columna) {
    setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  }

  function exportarCSV() {
    // Versión simple. En el Sprint de reportes (UT-43) se reemplaza por SheetJS / jsPDF.
    const filas = [
      ["ID", "Producto", "Marca", "Capacidad", "Categoría", "Stock", "Mínimo", "P. venta", "Estado"],
      ...filtrados.map((p) => [
        p.id_producto, p.nombre, p.marca, p.capacidad, p.categoria,
        p.stock_actual, p.stock_minimo, p.precio_venta.toFixed(2), p.estado,
      ]),
    ];
    const csv = filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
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
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
            <tr>
              {encabezado("id_producto", "ID")}
              {encabezado("nombre", "Producto")}
              {encabezado("marca", "Marca")}
              <th className="px-4 py-3 font-medium uppercase">Capacidad</th>
              {encabezado("categoria", "Categoría")}
              {encabezado("stock_actual", "Stock / Mín", true)}
              {encabezado("precio_venta", "P. venta", true)}
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-muted">
                  No se encontraron productos con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((p) => {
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
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/productos/${p.id_producto}/editar`}
                      className="text-brand hover:text-brand-hover hover:underline"
                    >
                      Editar
                    </Link>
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
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtrados.length)} de ${filtrados.length} productos`}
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
    </Card>
  );
}
