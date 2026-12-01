"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { MOTIVOS_MERMA } from "@/modules/mermas/mermas.schema";
import { cn, codigoMerma, formatSoles } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Input, Select } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";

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

export type FilaMerma = {
  id_merma: number;
  id_documento_merma: number | null;
  fecha: string;
  producto: string;
  marca: string;
  cantidad: number;
  motivo: string;
  costo_unitario: number;
  costo_total: number;
  responsable: string;
  observaciones: string | null;
};

/** UT-33: historial de mermas con búsqueda, filtro por motivo y paginación. */
export function MermasTable({ mermas }: { mermas: FilaMerma[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [motivo, setMotivo] = useState("todos");
  const [pagina, setPagina] = useState(1);

  // Motivos actuales + los que existan en registros anteriores.
  const motivos = useMemo(
    () => Array.from(new Set<string>([...MOTIVOS_MERMA, ...mermas.map((m) => m.motivo)])),
    [mermas],
  );

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return mermas
      .filter(
        (m) =>
          !q ||
          m.producto.toLowerCase().includes(q) ||
          m.marca.toLowerCase().includes(q) ||
          (m.id_documento_merma !== null && codigoMerma(m.id_documento_merma).toLowerCase().includes(q)),
      )
      .filter((m) => motivo === "todos" || m.motivo === motivo);
  }, [mermas, busqueda, motivo]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);
  const costoFiltrado = filtradas.reduce((s, m) => s + m.costo_total, 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por producto, marca o documento…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            aria-label="Buscar mermas"
          />
        </div>
        <Select
          className="w-auto min-w-44"
          value={motivo}
          onChange={(e) => { setMotivo(e.target.value); setPagina(1); }}
          aria-label="Filtrar por motivo"
        >
          <option value="todos">Todos los motivos</option>
          {motivos.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Documento</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">Cant.</th>
              <th className="px-4 py-3 font-medium">Motivo</th>
              <th className="px-4 py-3 text-right font-medium">Costo unit.</th>
              <th className="px-4 py-3 text-right font-medium">Costo total</th>
              <th className="px-4 py-3 font-medium">Responsable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted">
                  No se encontraron mermas con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((m) => (
              <tr key={m.id_merma} className="hover:bg-slate-50" title={m.observaciones ?? undefined}>
                <td className="px-4 py-3 font-mono whitespace-nowrap text-muted">{fmtFecha.format(new Date(m.fecha))}</td>
                <td className="px-4 py-3 font-mono whitespace-nowrap text-xs">
                  {m.id_documento_merma !== null ? codigoMerma(m.id_documento_merma) : <span className="text-muted">—</span>}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{m.producto}</div>
                  {m.marca && <div className="text-xs text-muted">{m.marca}</div>}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-danger">−{m.cantidad}</td>
                <td className="px-4 py-3">
                  {m.motivo}
                  {m.observaciones && <div className="max-w-64 truncate text-xs text-muted">{m.observaciones}</div>}
                </td>
                <td className="px-4 py-3 text-right font-mono">{formatSoles(m.costo_unitario)}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{formatSoles(m.costo_total)}</td>
                <td className="px-4 py-3 text-muted">{m.responsable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[13px] text-muted">
        <span>
          {filtradas.length === 0
            ? "Sin resultados"
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(paginaActual * POR_PAGINA, filtradas.length)} de ${filtradas.length} mermas · Costo: ${formatSoles(costoFiltrado)}`}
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
