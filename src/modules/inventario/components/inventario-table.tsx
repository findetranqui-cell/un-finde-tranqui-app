// src/modules/inventario/components/inventario-table.tsx
"use client";
/**
 * UT-37 / UT-355 / UT-43 · Tabla combinada con filtros sincronizados a la URL,
 * paginación client-side y menú de exportación (Excel / PDF / CSV).
 *
 * Decisiones aplicadas:
 *   - Una tabla combinada con columna "Tipo" (D2).
 *   - Paginación única sobre la lista combinada, 10 filas/página (D8).
 *   - Filtro de motivo unificado con unión de catálogos + valores presentes (D7).
 *   - Filtros codificados en URL para que sean compartibles y persistan al recargar.
 *   - Menú desplegable con 3 opciones: Excel, PDF, CSV (D3).
 *   - Estado de carga "Generando reporte…" con spinner y botón deshabilitado (D13).
 *   - Validación previa: si no hay filas filtradas → toast de error (D14).
 *   - Límite de 5,000 filas con toast de advertencia (D9).
 *   - Toast de éxito tras descarga (UT-355 FASE E, punto 13).
 *   - Los filtros se mantienen tras exportar (viven en la URL) (D15).
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, FileSpreadsheet, FileText, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import type { FilaInventario, TipoInventario } from "@/modules/inventario/inventario.service";
import {
  exportarAjustesExcel,
  exportarAjustesPdf,
  exportarMermasExcel,
  exportarMermasPdf,
} from "@/modules/inventario/exportacion-inventario";
import { cn, formatSoles } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Input, Select } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/status-pill";

const POR_PAGINA = 10;
const LIMITE_EXPORTACION = 5000;

// Mismo resultado en servidor y navegador: zona fija de Lima.
const fmtDia = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const fmtHora = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Lee los filtros iniciales desde los search params de la URL.
 * Se usa para hidratar el estado al montar el componente.
 */
function leerFiltrosIniciales(searchParams: URLSearchParams) {
  return {
    q: searchParams.get("q") ?? "",
    tipo: (searchParams.get("tipo") as TipoInventario | null) ?? "",
    motivo: searchParams.get("motivo") ?? "",
    desde: searchParams.get("desde") ?? "",
    hasta: searchParams.get("hasta") ?? "",
  };
}

/**
 * Construye el query string a partir de los filtros activos.
 * Omite los valores vacíos para que la URL sea limpia.
 */
function construirQueryString(filtros: {
  q: string;
  tipo: string;
  motivo: string;
  desde: string;
  hasta: string;
}): string {
  const params = new URLSearchParams();
  if (filtros.q.trim()) params.set("q", filtros.q.trim());
  if (filtros.tipo) params.set("tipo", filtros.tipo);
  if (filtros.motivo) params.set("motivo", filtros.motivo);
  if (filtros.desde) params.set("desde", filtros.desde);
  if (filtros.hasta) params.set("hasta", filtros.hasta);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function InventarioTable({
  filas,
  motivosDisponibles,
  usuario,
}: {
  filas: FilaInventario[];
  motivosDisponibles: string[];
  usuario: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pendiente, startTransition] = useTransition();

  const iniciales = useMemo(() => leerFiltrosIniciales(searchParams), [searchParams]);

  const [pagina, setPagina] = useState(1);
  const [q, setQ] = useState(iniciales.q);
  const [tipo, setTipo] = useState<string>(iniciales.tipo);
  const [motivo, setMotivo] = useState(iniciales.motivo);
  const [desde, setDesde] = useState(iniciales.desde);
  const [hasta, setHasta] = useState(iniciales.hasta);

  // Estado de exportación y menú desplegable
  const [exportando, setExportando] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Cerrar el menú al hacer click fuera
  useEffect(() => {
    if (!menuAbierto) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuAbierto(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuAbierto]);

  // Aplicar filtros en memoria
  const filtradas = useMemo(() => {
    const qLower = q.trim().toLowerCase();
    const desdeISO = desde ? `${desde}T00:00:00` : null;
    const hastaISO = hasta ? `${hasta}T23:59:59` : null;

    return filas.filter((f) => {
      if (tipo && f.tipo !== tipo) return false;
      if (motivo && f.motivo !== motivo) return false;
      if (desdeISO && f.fecha < desdeISO) return false;
      if (hastaISO && f.fecha > hastaISO) return false;

      if (qLower) {
        const texto = [
          f.producto,
          f.detalle,
          f.documento,
          f.motivo,
          f.responsable,
          f.observaciones ?? "",
        ]
          .join(" ")
          .toLowerCase();

        if (!texto.includes(qLower)) return false;
      }

      return true;
    });
  }, [filas, q, tipo, motivo, desde, hasta]);

  // Paginación
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA,
  );

  // Sincronizar filtros con URL (sin recargar la página)
  function actualizarURL(nuevosFiltros: {
    q: string;
    tipo: string;
    motivo: string;
    desde: string;
    hasta: string;
  }) {
    const qs = construirQueryString(nuevosFiltros);
    startTransition(() => {
      router.push(`/inventario${qs}`, { scroll: false });
    });
  }

  function cambiarFiltro<K extends "q" | "tipo" | "motivo" | "desde" | "hasta">(
    key: K,
    valor: string,
  ) {
    const nuevosFiltros = { q, tipo, motivo, desde, hasta, [key]: valor };

    switch (key) {
      case "q":
        setQ(valor);
        break;
      case "tipo":
        setTipo(valor);
        break;
      case "motivo":
        setMotivo(valor);
        break;
      case "desde":
        setDesde(valor);
        break;
      case "hasta":
        setHasta(valor);
        break;
    }

    setPagina(1);
    actualizarURL(nuevosFiltros);
  }

  function limpiarFiltros() {
    setQ("");
    setTipo("");
    setMotivo("");
    setDesde("");
    setHasta("");
    setPagina(1);
    actualizarURL({ q: "", tipo: "", motivo: "", desde: "", hasta: "" });
  }

  const hayFiltros = Boolean(q.trim() || tipo || motivo || desde || hasta);

  // ---------------------------------------------------------------------------
  // Exportación
  // ---------------------------------------------------------------------------
  /**
   * Determina si las filas filtradas son mermas, ajustes o mixtas.
   * Si el filtro de tipo está activo, usa ese; si no, analiza las filas.
   */
  function tipoReporte(): "mermas" | "ajustes" | "mixto" {
    if (tipo === "merma") return "mermas";
    if (tipo === "ajuste") return "ajustes";
    const todasMermas = filtradas.every((f) => f.tipo === "merma");
    const todasAjustes = filtradas.every((f) => f.tipo === "ajuste");
    if (todasMermas) return "mermas";
    if (todasAjustes) return "ajustes";
    return "mixto";
  }

  /**
   * Prepara las filas para exportar: valida que haya datos, trunca si supera
   * el límite y devuelve las filas a exportar.
   * Lanza un error si no hay filas (para que el caller muestre toast de error).
   */
  function prepararFilas(): FilaInventario[] {
    if (filtradas.length === 0) {
      throw new Error("No se encontraron registros para los filtros aplicados");
    }
    if (filtradas.length > LIMITE_EXPORTACION) {
      toast.warning("Reporte truncado a 5,000 registros", {
        description: "Usa los filtros para acotar el periodo.",
      });
      return filtradas.slice(0, LIMITE_EXPORTACION);
    }
    return filtradas;
  }

  async function exportarExcel() {
    setMenuAbierto(false);
    setExportando(true);
    try {
      const filasExportar = prepararFilas();
      const reporte = tipoReporte();

      if (reporte === "mixto") {
        // Si hay mezcla, exportamos dos archivos separados (uno por tipo)
        const mermas = filasExportar.filter((f) => f.tipo === "merma");
        const ajustes = filasExportar.filter((f) => f.tipo === "ajuste");
        if (mermas.length > 0) await exportarMermasExcel(mermas, { q, tipo, motivo, desde, hasta });
        if (ajustes.length > 0) await exportarAjustesExcel(ajustes, { q, tipo, motivo, desde, hasta });
      } else if (reporte === "mermas") {
        await exportarMermasExcel(filasExportar, { q, tipo, motivo, desde, hasta });
      } else {
        await exportarAjustesExcel(filasExportar, { q, tipo, motivo, desde, hasta });
      }

      toast.success("¡Reporte generado con éxito! Iniciando descarga");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  function exportarPdf() {
    setMenuAbierto(false);
    setExportando(true);
    try {
      const filasExportar = prepararFilas();
      const reporte = tipoReporte();
      const metadatos = {
        usuario,
        generadoEn: new Date().toISOString(),
        empresa: "Un Finde Tranqui",
      };

      if (reporte === "mixto") {
        const mermas = filasExportar.filter((f) => f.tipo === "merma");
        const ajustes = filasExportar.filter((f) => f.tipo === "ajuste");
        if (mermas.length > 0) exportarMermasPdf(mermas, { q, tipo, motivo, desde, hasta }, metadatos);
        if (ajustes.length > 0) exportarAjustesPdf(ajustes, { q, tipo, motivo, desde, hasta }, metadatos);
      } else if (reporte === "mermas") {
        exportarMermasPdf(filasExportar, { q, tipo, motivo, desde, hasta }, metadatos);
      } else {
        exportarAjustesPdf(filasExportar, { q, tipo, motivo, desde, hasta }, metadatos);
      }

      toast.success("¡Reporte generado con éxito! Iniciando descarga");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  function exportarCSV() {
    setMenuAbierto(false);
    setExportando(true);
    try {
      const filasExportar = prepararFilas();

      const encabezado = [
        "Tipo",
        "Fecha",
        "Documento",
        "Producto",
        "Detalle",
        "Cantidad",
        "Motivo",
        "Impacto",
        "Responsable",
        "Observaciones",
      ];

      const filasCSV = filasExportar.map((f) => [
        f.tipo === "merma" ? "Merma" : "Ajuste",
        fmtDia.format(new Date(f.fecha)) + " " + fmtHora.format(new Date(f.fecha)),
        f.documento,
        f.producto,
        f.detalle,
        f.cantidad,
        f.motivo,
        f.impacto.toFixed(2),
        f.responsable,
        f.observaciones ?? "",
      ]);

      const csv = [encabezado, ...filasCSV]
        .map((fila) =>
          fila
            .map((celda) => `"${String(celda).replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\n");

      const url = URL.createObjectURL(
        new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `inventario-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);

      toast.success("¡Reporte generado con éxito! Iniciando descarga");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  return (
    <Card>
      {/* Barra de filtros */}
      <div className="flex flex-wrap items-end gap-3 border-b border-border p-4">
        {/* Buscador */}
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="filtro-inventario-q" className="text-[13px] font-medium text-slate-700">
            Buscar
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="filtro-inventario-q"
              placeholder="Producto, documento, motivo, responsable…"
              className="pl-9"
              value={q}
              onChange={(e) => cambiarFiltro("q", e.target.value)}
            />
          </div>
        </div>

        {/* Tipo */}
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-inventario-tipo" className="text-[13px] font-medium text-slate-700">
            Tipo
          </label>
          <Select
            id="filtro-inventario-tipo"
            className="w-auto min-w-36"
            value={tipo}
            onChange={(e) => cambiarFiltro("tipo", e.target.value)}
          >
            <option value="">Todos</option>
            <option value="merma">Solo mermas</option>
            <option value="ajuste">Solo ajustes</option>
          </Select>
        </div>

        {/* Motivo */}
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-inventario-motivo" className="text-[13px] font-medium text-slate-700">
            Motivo
          </label>
          <Select
            id="filtro-inventario-motivo"
            className="w-auto min-w-56"
            value={motivo}
            onChange={(e) => cambiarFiltro("motivo", e.target.value)}
          >
            <option value="">Todos los motivos</option>
            {motivosDisponibles.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </div>

        {/* Desde */}
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-inventario-desde" className="text-[13px] font-medium text-slate-700">
            Desde
          </label>
          <Input
            id="filtro-inventario-desde"
            type="date"
            value={desde}
            onChange={(e) => cambiarFiltro("desde", e.target.value)}
            className="w-auto"
          />
        </div>

        {/* Hasta */}
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-inventario-hasta" className="text-[13px] font-medium text-slate-700">
            Hasta
          </label>
          <Input
            id="filtro-inventario-hasta"
            type="date"
            value={hasta}
            onChange={(e) => cambiarFiltro("hasta", e.target.value)}
            className="w-auto"
          />
        </div>

        {/* Botones de acción */}
        <div className="flex gap-2">
          {hayFiltros && (
            <Button variant="secondary" onClick={limpiarFiltros} title="Limpiar filtros">
              <X className="size-4" /> Limpiar
            </Button>
          )}

          {/* Menú desplegable de exportación */}
          <div ref={menuRef} className="relative">
            <Button
              variant="secondary"
              onClick={() => setMenuAbierto((v) => !v)}
              disabled={exportando}
            >
              {exportando ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generando reporte…
                </>
              ) : (
                <>
                  <Download className="size-4" />
                  Exportar
                </>
              )}
            </Button>

            {menuAbierto && (
              <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-md border border-border bg-white shadow-lg">
                <button
                  type="button"
                  onClick={exportarExcel}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="size-4 text-success" />
                  <div>
                    <p className="font-medium">Excel (.xlsx)</p>
                    <p className="text-xs text-muted">Con fórmulas y estilos</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={exportarPdf}
                  className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="size-4 text-danger" />
                  <div>
                    <p className="font-medium">PDF (.pdf)</p>
                    <p className="text-xs text-muted">Con metadatos y cabecera</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={exportarCSV}
                  className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Download className="size-4 text-info" />
                  <div>
                    <p className="font-medium">CSV (.csv)</p>
                    <p className="text-xs text-muted">Texto plano compatible</p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabla */}
      <div className="overflow-x-auto" aria-busy={pendiente}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Documento</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">Cantidad</th>
              <th className="px-4 py-3 font-medium">Motivo</th>
              <th className="px-4 py-3 text-right font-medium">Impacto</th>
              <th className="px-4 py-3 font-medium">Responsable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted">
                  No hay registros de inventario con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((f) => (
              <tr key={f.key} className="hover:bg-slate-50">
                {/* Tipo */}
                <td className="px-4 py-3">
                  <StatusPill tone={f.tipo === "merma" ? "danger" : "info"}>
                    {f.tipo === "merma" ? "Merma" : "Ajuste"}
                  </StatusPill>
                </td>

                {/* Fecha */}
                <td className="px-4 py-3 font-mono whitespace-nowrap text-muted">
                  <div className="leading-tight">
                    <div>{fmtDia.format(new Date(f.fecha))}</div>
                    <div className="text-[11px] text-slate-400">
                      {fmtHora.format(new Date(f.fecha))}
                    </div>
                  </div>
                </td>

                {/* Documento */}
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-muted">
                  {f.documento}
                </td>

                {/* Producto */}
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{f.producto}</div>
                  {f.detalle && (
                    <div className="text-xs text-muted">{f.detalle}</div>
                  )}
                </td>

                {/* Cantidad */}
                <td className="px-4 py-3 text-right font-mono font-semibold">
                  {f.tipo === "merma" ? (
                    <span className="text-danger">−{f.cantidad}</span>
                  ) : (
                    <span
                      className={cn(
                        f.impacto > 0 ? "text-success" : f.impacto < 0 ? "text-danger" : "text-slate-900",
                      )}
                    >
                      {f.impacto > 0 ? "+" : f.impacto < 0 ? "−" : ""}
                      {f.cantidad}
                    </span>
                  )}
                </td>

                {/* Motivo */}
                <td className="px-4 py-3">
                  {f.motivo}
                  {f.observaciones && (
                    <div
                      className="max-w-64 truncate text-xs text-muted"
                      title={f.observaciones}
                    >
                      {f.observaciones}
                    </div>
                  )}
                </td>

                {/* Impacto */}
                <td className="px-4 py-3 text-right font-mono">
                  <span
                    className={cn(
                      "font-semibold",
                      f.impacto > 0
                        ? "text-success"
                        : f.impacto < 0
                          ? "text-danger"
                          : "text-muted",
                    )}
                  >
                    {f.impacto > 0 ? "+" : f.impacto < 0 ? "−" : ""}
                    {formatSoles(Math.abs(f.impacto))}
                  </span>
                </td>

                {/* Responsable */}
                <td className="px-4 py-3 text-muted">{f.responsable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtradas.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(
                paginaActual * POR_PAGINA,
                filtradas.length,
              )} de ${filtradas.length} registros`}
        </span>
        {totalPaginas > 1 && (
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
        )}
      </div>
    </Card>
  );
}