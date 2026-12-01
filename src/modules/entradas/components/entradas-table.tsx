"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Eye, Search, X } from "lucide-react";
import type { Entrada } from "@/modules/entradas/entradas.types";
import { cn, formatFecha, formatSoles } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { Input, Select } from "@/shared/ui/field";
import { StatusPill } from "@/shared/ui/status-pill";
import { DescargarEntradaButton } from "./descargar-entrada-button";

const POR_PAGINA = 10;

const nombreDocumento = (tipo: string) =>
  ({ factura: "Factura", boleta: "Boleta", guia: "Guía", otro: "Otro" }[tipo] ?? tipo);

function documento(e: Entrada) {
  return `${nombreDocumento(e.tipo_documento)}${e.serie && e.numero ? ` ${e.serie}-${e.numero}` : ""}`;
}

export function EntradasTable({ entradas }: { entradas: Entrada[] }) {
  const [pagina, setPagina] = React.useState(1);
  const [q, setQ] = React.useState("");
  const [desde, setDesde] = React.useState("");
  const [hasta, setHasta] = React.useState("");
  const [estado, setEstado] = React.useState<"todos" | "registrada" | "anulada">("todos");

  const hayFiltros = Boolean(q.trim() || desde || hasta || estado !== "todos");
  const filtradas = entradas.filter((entrada) => {
    const texto = `${documento(entrada)} ${entrada.proveedor?.nombre ?? ""}`.toLowerCase();
    const fecha = entrada.fecha_documento.slice(0, 10);
    return (
      (!q.trim() || texto.includes(q.trim().toLowerCase())) &&
      (!desde || fecha >= desde) &&
      (!hasta || fecha <= hasta) &&
      (estado === "todos" || entrada.estado === estado)
    );
  });

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const filas = filtradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  function cambiarFiltro(setter: (valor: string) => void, valor: string) {
    setter(valor);
    setPagina(1);
  }

  function limpiarFiltros() {
    setQ("");
    setDesde("");
    setHasta("");
    setEstado("todos");
    setPagina(1);
  }

  function exportarCSV() {
    const encabezado = ["Documento", "Fecha", "Proveedor", "Subtotal", "Total", "Estado"];
    const filasCSV = filtradas.map((e) => [
      documento(e),
      formatFecha(e.fecha_documento),
      e.proveedor?.nombre ?? `Proveedor #${e.id_proveedor}`,
      e.subtotal.toFixed(2),
      e.total.toFixed(2),
      e.estado,
    ]);
    const csv = [encabezado, ...filasCSV]
      .map((fila) => fila.map((celda) => `"${String(celda).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "compras.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="filtro-compra" className="text-[13px] font-medium text-slate-700">Buscar</label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="filtro-compra"
              placeholder="Proveedor o documento…"
              className="pl-9"
              value={q}
              onChange={(e) => cambiarFiltro(setQ, e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-compra-desde" className="text-[13px] font-medium text-slate-700">Desde</label>
          <Input id="filtro-compra-desde" type="date" value={desde} onChange={(e) => cambiarFiltro(setDesde, e.target.value)} className="w-auto" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-compra-hasta" className="text-[13px] font-medium text-slate-700">Hasta</label>
          <Input id="filtro-compra-hasta" type="date" value={hasta} onChange={(e) => cambiarFiltro(setHasta, e.target.value)} className="w-auto" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-compra-estado" className="text-[13px] font-medium text-slate-700">Estado</label>
          <Select id="filtro-compra-estado" className="w-auto min-w-36" value={estado} onChange={(e) => { setEstado(e.target.value as "todos" | "registrada" | "anulada"); setPagina(1); }}>
            <option value="todos">Todas</option>
            <option value="registrada">Registradas</option>
            <option value="anulada">Anuladas</option>
          </Select>
        </div>
        <div className="flex gap-2">
          {hayFiltros && <Button variant="secondary" onClick={limpiarFiltros} title="Limpiar filtros"><X className="size-4" /> Limpiar</Button>}
          <Button variant="secondary" onClick={exportarCSV}><Download className="size-4" /> Exportar</Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium uppercase">Documento</th>
              <th className="px-4 py-3 font-medium uppercase">Fecha</th>
              <th className="px-4 py-3 font-medium uppercase">Proveedor</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Subtotal</th>
              <th className="px-4 py-3 text-right font-medium uppercase">Total</th>
              <th className="px-4 py-3 font-medium uppercase">Estado</th>
              <th className="px-4 py-3 text-center font-medium uppercase">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filas.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">No se encontraron compras con esos filtros.</td></tr>}
            {filas.map((e) => (
              <tr key={e.id_entrada} className={cn("hover:bg-slate-50", e.estado === "anulada" && "opacity-60")}>
                <td className="px-4 py-3 font-mono text-muted"><Link href={`/entradas/${e.id_entrada}`} className="text-brand hover:underline">{documento(e)}</Link></td>
                <td className="px-4 py-3 font-mono text-muted">{formatFecha(e.fecha_documento)}</td>
                <td className="px-4 py-3">{e.proveedor?.nombre ?? `Proveedor #${e.id_proveedor}`}</td>
                <td className="px-4 py-3 text-right font-mono">{formatSoles(e.subtotal)}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{formatSoles(e.total)}</td>
                <td className="px-4 py-3"><StatusPill tone={e.estado === "registrada" ? "success" : "danger"}>{e.estado === "registrada" ? "Registrada" : "Anulada"}</StatusPill></td>
                <td className="px-4 py-3 text-center"><div className="inline-flex items-center justify-center gap-3"><Link href={`/entradas/${e.id_entrada}`} className="inline-flex items-center gap-1 text-brand hover:text-brand-hover hover:underline" title="Ver documento"><Eye className="size-3.5" aria-hidden /> Ver doc.</Link><DescargarEntradaButton idEntrada={e.id_entrada} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>{filtradas.length === 0 ? "Sin resultados" : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtradas.length)} de ${filtradas.length} compras`}</span>
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>Anterior</Button>
          {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => <button key={n} onClick={() => setPagina(n)} aria-current={n === paginaActual ? "page" : undefined} className={cn("size-8 rounded-[6px] font-mono text-xs", n === paginaActual ? "bg-navy text-white" : "hover:bg-slate-100")}>{n}</button>)}
          <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === totalPaginas} onClick={() => setPagina(paginaActual + 1)}>Siguiente</Button>
        </div>
      </div>
    </Card>
  );
}

