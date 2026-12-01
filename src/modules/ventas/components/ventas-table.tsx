"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, Download, Eye, Search, X } from "lucide-react";
import type { Venta } from "@/modules/ventas/ventas.types";
import type { CupoAnulacion } from "@/modules/ventas/ventas.service";
import { formatFecha, formatSoles, cn } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { Input, Select } from "@/shared/ui/field";
import { StatusPill } from "@/shared/ui/status-pill";
import { AnularVentaButton } from "./anular-venta-button";
import { DetalleVentaModal } from "./detalle-venta-modal";
import { DescargarDuplicadoVentaButton } from "./descargar-duplicado-venta-button";

const POR_PAGINA = 10;

/**
 * Etiqueta para ventas sin cliente identificado.
 * SUNAT la llama "Cliente Vario" (Reglamento de Comprobantes de Pago).
 * Se mantiene el mismo término que el formulario de venta para no confundir
 * al cajero entre pantallas.
 */
const CLIENTE_VARIO = "Cliente Vario";

function nombreCliente(v: Venta): string {
  return v.cliente_nombre ?? CLIENTE_VARIO;
}

export function VentasTable({
  ventas,
  totalInicial,
  cupoInicial,
}: {
  ventas: Venta[];
  totalInicial: number;
  cupoInicial: CupoAnulacion | null;
}) {
  const router = useRouter();

  /* Las filas viven en estado local porque la tabla se re-consulta vía
     fetch cada vez que cambian filtros, página o el contador de recarga.
     El prop `ventas` solo se usa como valor inicial del primer render. */
  const [filas, setFilas] = useState(ventas);
  const [total, setTotal] = useState(totalInicial);
  const [cupoAnulacion, setCupoAnulacion] = useState<CupoAnulacion | null>(cupoInicial);
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);

  /* Contador que fuerza un re-fetch cuando lo incrementamos. Se necesita
     porque `router.refresh()` no reinicia los useState locales: solo
     actualiza los props del Server Component, y useState los ignora tras
     el primer render. Sin esto, anular una venta no se refleja en la tabla
     hasta recargar la página entera. */
  const [recarga, setRecarga] = useState(0);

  // Filtros
  const [qCliente, setQCliente] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [estado, setEstado] = useState<"todos" | "activo" | "anulado">("todos");

  // Modal de detalle
  const [detalleId, setDetalleId] = useState<number | null>(null);

  const hayFiltros = Boolean(qCliente || desde || hasta || estado !== "todos");

  useEffect(() => {
    const ctrl = new AbortController();
    const params = new URLSearchParams({ pagina: String(pagina), limite: String(POR_PAGINA) });
    if (qCliente.trim()) params.set("q_cliente", qCliente.trim());
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    if (estado !== "todos") params.set("estado", estado);

    async function cargar() {
      setCargando(true);
      try {
        const res = await fetch(`/api/ventas?${params}`, { signal: ctrl.signal });
        const json: {
          data?: Venta[];
          paginacion?: { total?: number };
          cupo_anulacion?: CupoAnulacion | null;
          error?: string;
        } = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudo consultar ventas");
        setFilas(Array.isArray(json.data) ? json.data : []);
        setTotal(json.paginacion?.total ?? 0);
        setCupoAnulacion(json.cupo_anulacion ?? null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") toast.error((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setCargando(false);
      }
    }
    void cargar();
    return () => ctrl.abort();
  }, [pagina, qCliente, desde, hasta, estado, recarga]);

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);

  function limpiarFiltros() {
    setQCliente("");
    setDesde("");
    setHasta("");
    setEstado("todos");
    setPagina(1);
  }

  /** Recarga la tabla desde el servidor sin salir de la página. */
  function recargar() {
    setRecarga((n) => n + 1);
    // También refresca el Server Component (contador del subtítulo, etc.)
    router.refresh();
  }

  function exportarCSV() {
    const head = ["ID", "Fecha", "Serie-Correlativo", "Cliente", "Doc. cliente", "Forma de pago", "Subtotal", "IGV", "ISC", "Total", "Estado"];
    const rows = filas.map((v) => [
      v.id_venta,
      formatFecha(v.fecha),
      v.serie_correlativo ?? `${v.serie ?? ""}-${v.correlativo ?? ""}`,
      nombreCliente(v),
      v.cliente_documento ? `${v.tipo_doc_cliente ?? "Doc"} ${v.cliente_documento}` : "—",
      v.forma_pago,
      v.subtotal.toFixed(2),
      v.igv.toFixed(2),
      v.isc.toFixed(2),
      v.total.toFixed(2),
      v.estado,
    ]);
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "ventas.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const cupoBloqueado = cupoAnulacion !== null && !cupoAnulacion.puede_anular;

  // Anulaciones realmente disponibles: el mínimo entre el cupo del usuario y
  // el global. Mostrar solo `usuario.restantes` sería engañoso cuando el cupo
  // global está más ajustado (o viceversa).
  const restantes = cupoAnulacion
    ? Math.min(cupoAnulacion.usuario.restantes, cupoAnulacion.global.restantes)
    : 0;

  return (
    <>
      <Card>
        {/* Filtros: cliente + rango de fechas + estado. */}
        <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <div className="flex min-w-64 flex-1 flex-col gap-1">
            <label htmlFor="filtro-cliente" className="text-[13px] font-medium text-slate-700">
              Buscar
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="filtro-cliente"
                placeholder="DNI, RUC o nombre del cliente…"
                className="pl-9"
                value={qCliente}
                onChange={(e) => { setQCliente(e.target.value); setPagina(1); }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="filtro-desde" className="text-[13px] font-medium text-slate-700">
              Desde
            </label>
            <Input
              id="filtro-desde"
              type="date"
              value={desde}
              onChange={(e) => { setDesde(e.target.value); setPagina(1); }}
              className="w-auto"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="filtro-hasta" className="text-[13px] font-medium text-slate-700">
              Hasta
            </label>
            <Input
              id="filtro-hasta"
              type="date"
              value={hasta}
              onChange={(e) => { setHasta(e.target.value); setPagina(1); }}
              className="w-auto"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="filtro-estado" className="text-[13px] font-medium text-slate-700">
              Estado
            </label>
            <Select
              id="filtro-estado"
              className="w-auto min-w-36"
              value={estado}
              onChange={(e) => { setEstado(e.target.value as "todos" | "activo" | "anulado"); setPagina(1); }}
            >
              <option value="todos">Todas</option>
              <option value="activo">Activas</option>
              <option value="anulado">Anuladas</option>
            </Select>
          </div>

          <div className="flex gap-2">
            {hayFiltros && (
              <Button variant="secondary" onClick={limpiarFiltros} title="Limpiar filtros">
                <X className="size-4" /> Limpiar
              </Button>
            )}
            <Button variant="secondary" onClick={exportarCSV}>
              <Download className="size-4" /> Exportar
            </Button>
          </div>
        </div>

        {/* Resumen del cupo de anulaciones del mes */}
        {cupoAnulacion && (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2 text-xs",
              cupoBloqueado
                ? "bg-red-50 text-danger"
                : restantes === 1
                  ? "bg-amber-50 text-warning"
                  : "bg-slate-50 text-muted",
            )}
          >
            <span className="font-medium">
              Cupo de anulaciones · {cupoAnulacion.mes}
            </span>
            <span className="font-semibold">
              {cupoBloqueado
                ? "Cupo agotado este mes"
                : restantes === 1
                  ? "Te queda 1 anulación este mes"
                  : `Te quedan ${restantes} anulaciones este mes`}
            </span>
          </div>
        )}

        <div className="overflow-x-auto" aria-busy={cargando}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium uppercase">Documento</th>
                <th className="px-4 py-3 font-medium uppercase">Fecha</th>
                <th className="px-4 py-3 font-medium uppercase">Cliente</th>
                <th className="px-4 py-3 text-right font-medium uppercase">Total</th>
                <th className="px-4 py-3 font-medium uppercase">Estado</th>
                <th className="px-4 py-3 text-center font-medium uppercase">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filas.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted">
                    {cargando ? "Cargando…" : "No se encontraron ventas con esos filtros."}
                  </td>
                </tr>
              )}
              {filas.map((v) => (
                <tr
                  key={v.id_venta}
                  className={cn(
                    "hover:bg-slate-50",
                    v.estado === "anulado" && "bg-slate-50/60",
                  )}
                >
                  <td className="px-4 py-3 font-mono text-muted">
                    {v.serie_correlativo ?? (v.serie && v.correlativo ? `${v.serie}-${v.correlativo}` : `#${v.id_venta}`)}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted">{formatFecha(v.fecha)}</td>
                  <td className="px-4 py-3">{nombreCliente(v)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatSoles(v.total)}</td>
                  <td className="px-4 py-3">
                    {v.estado === "activo"
                      ? <StatusPill tone="success">Activa</StatusPill>
                      : <StatusPill tone="danger">Anulada</StatusPill>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {/* Única acción para ventas anuladas: ver el detalle.
                        Las ventas activas además pueden anularse. La edición
                        está prohibida: para corregir, se anula y se registra
                        una nueva (ver PUT 405 en /api/ventas/[id]). */}
                    <div className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                      <button
                        type="button"
                        onClick={() => setDetalleId(v.id_venta)}
                        className="inline-flex items-center gap-1 text-brand hover:text-brand-hover hover:underline"
                        title="Ver detalle de la venta"
                      >
                        <Eye className="size-3.5" aria-hidden /> Ver doc.
                      </button>

                      <DescargarDuplicadoVentaButton idVenta={v.id_venta} />

                      {v.estado === "activo" && (
                        <AnularVentaButton
                          idVenta={v.id_venta}
                          documento={v.serie_correlativo ?? `#${v.id_venta}`}
                          cupoAnulacion={cupoAnulacion}
                          onSuccess={recargar}
                          icon={<Ban className="size-3.5" aria-hidden />}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
          <span>
            {cargando
              ? "Actualizando…"
              : total === 0
              ? "Sin resultados"
              : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, total)} de ${total} ventas`}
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

      {detalleId !== null && (
        <DetalleVentaModal idVenta={detalleId} onClose={() => setDetalleId(null)} />
      )}
    </>
  );
}
