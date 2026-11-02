"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { MOTIVOS_AJUSTE } from "@/lib/validations";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

const POR_PAGINA = 10;

// Mismo resultado en servidor y navegador: zona fija de Lima
const fmtFecha = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export type FilaAjuste = {
  id_ajuste: number;
  fecha: string;
  producto: string;
  detalle: string;
  stock_anterior: number;
  stock_fisico: number;
  diferencia: number;
  motivo: string;
  responsable: string;
  observaciones: string | null;
};

/** UT-32 / UT-37: historial de ajustes con búsqueda, filtro por motivo y paginación. */
export function AjustesTable({ ajustes }: { ajustes: FilaAjuste[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [motivo, setMotivo] = useState("todos");
  const [pagina, setPagina] = useState(1);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return ajustes
      .filter((a) => !q || a.producto.toLowerCase().includes(q) || a.detalle.toLowerCase().includes(q))
      .filter((a) => motivo === "todos" || a.motivo === motivo);
  }, [ajustes, busqueda, motivo]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por producto o marca…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            aria-label="Buscar ajustes"
          />
        </div>
        <Select
          className="w-auto min-w-52"
          value={motivo}
          onChange={(e) => { setMotivo(e.target.value); setPagina(1); }}
          aria-label="Filtrar por motivo"
        >
          <option value="todos">Todos los motivos</option>
          {MOTIVOS_AJUSTE.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">Stock anterior</th>
              <th className="px-4 py-3 text-right font-medium">Diferencia</th>
              <th className="px-4 py-3 text-right font-medium">Stock resultante</th>
              <th className="px-4 py-3 font-medium">Motivo</th>
              <th className="px-4 py-3 font-medium">Responsable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  No se encontraron ajustes con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((a) => (
              <tr key={a.id_ajuste} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono whitespace-nowrap text-muted">{fmtFecha.format(new Date(a.fecha))}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{a.producto}</div>
                  {a.detalle && <div className="text-xs text-muted">{a.detalle}</div>}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">{a.stock_anterior}</td>
                <td
                  className={cn(
                    "px-4 py-3 text-right font-mono font-semibold",
                    a.diferencia > 0 ? "text-success" : "text-danger",
                  )}
                  title={a.diferencia > 0 ? "Sobrante: había más de lo registrado" : "Faltante: había menos de lo registrado"}
                >
                  {a.diferencia > 0 ? "+" : "−"}
                  {Math.abs(a.diferencia)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">{a.stock_fisico}</td>
                <td className="px-4 py-3">
                  {a.motivo}
                  {a.observaciones && (
                    <div className="max-w-64 truncate text-xs text-muted" title={a.observaciones}>{a.observaciones}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-muted">{a.responsable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtrados.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtrados.length)} de ${filtrados.length} ajustes`}
        </span>
        {totalPaginas > 1 && (
          <div className="flex items-center gap-1">
            <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>
              Anterior
            </Button>
            <Button variant="secondary" className="h-8 px-3" disabled={paginaActual === totalPaginas} onClick={() => setPagina(paginaActual + 1)}>
              Siguiente
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
