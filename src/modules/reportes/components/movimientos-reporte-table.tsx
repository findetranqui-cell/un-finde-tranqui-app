"use client";

import { useState } from "react";
import type { FilaReporte } from "@/modules/reportes/reportes.service";
import { cn } from "@/shared/utils";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/status-pill";

const POR_PAGINA = 20;

// Mismo resultado en servidor y navegador: zona fija de Lima
const fmtFecha = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function MovimientosReporteTable({ filas }: { filas: FilaReporte[] }) {
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const actual = Math.min(pagina, totalPaginas);
  const visibles = filas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA);

  return (
    <>
      <div className="border-b border-border px-5 py-3">
        <p className="text-[13px] text-muted">
          {filas.length === 0
            ? "Sin resultados"
            : `Mostrando ${(actual - 1) * POR_PAGINA + 1}–${Math.min(actual * POR_PAGINA, filas.length)} de ${filas.length} movimientos`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">Cantidad</th>
              <th className="px-4 py-3 font-medium">Motivo</th>
              <th className="px-4 py-3 font-medium">Responsable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted">
                  No hay movimientos que cumplan con los filtros seleccionados.
                </td>
              </tr>
            )}
            {visibles.map((m) => (
              <tr key={m.id_movimiento} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono whitespace-nowrap text-muted">{fmtFecha.format(new Date(m.fecha))}</td>
                <td className="px-4 py-3">
                  {m.tipo === "entrada" ? (
                    <StatusPill tone="success">Entrada</StatusPill>
                  ) : (
                    <StatusPill tone="info">Salida</StatusPill>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{m.producto}</div>
                  {m.detalle && <div className="text-xs text-muted">{m.detalle}</div>}
                </td>
                <td
                  className={cn(
                    "px-4 py-3 text-right font-mono font-semibold",
                    m.tipo === "entrada" ? "text-success" : "text-slate-900",
                  )}
                >
                  {m.tipo === "entrada" ? "+" : "−"}
                  {m.cantidad}
                </td>
                <td className="px-4 py-3">
                  {m.motivo}
                  {m.observaciones && <div className="max-w-64 truncate text-xs text-muted" title={m.observaciones}>{m.observaciones}</div>}
                </td>
                <td className="px-4 py-3 text-muted">{m.responsable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPaginas > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px] text-muted">
          <span>
            Página {actual} de {totalPaginas}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setPagina(actual - 1)} disabled={actual === 1}>
              Anterior
            </Button>
            <Button variant="secondary" onClick={() => setPagina(actual + 1)} disabled={actual === totalPaginas}>
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
