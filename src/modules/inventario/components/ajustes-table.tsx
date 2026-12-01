"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { MOTIVOS_AJUSTE, MOTIVOS_AJUSTE_ESPECIAL } from "@/modules/inventario/inventario.schema";
import { cn, formatSoles } from "@/shared/utils";
import { Card } from "@/shared/ui/card";
import { Input, Select } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";

const POR_PAGINA = 10;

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
  // UT-35 · nullable para mantener compatibilidad con ajustes antiguos
  // (flujo single-product de UT-25/UT-29, sin documento ni costo).
  id_documento: number | null;
  costo_unitario: number | null;
  impacto: number | null;
};

/**
 * UT-32 / UT-37 / UT-35: historial de ajustes con búsqueda, filtro por
 * motivo y paginación.
 *
 * Cambios de UT-35:
 *   * Columnas "Documento" e "Impacto" aparecen SOLO si al menos una fila
 *     del historial trae ese dato. Un entorno sin la migración aplicada
 *     (o con historial previo a la HU) se ve exactamente igual que antes.
 *   * El filtro de motivo combina los catálogos heredado y especial, más
 *     cualquier motivo que ya exista en los datos. Así el filtro cubre
 *     motivos de ajustes antiguos y de futuras ampliaciones sin necesidad
 *     de tocarlo de nuevo.
 */
export function AjustesTable({ ajustes }: { ajustes: FilaAjuste[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [motivo, setMotivo] = useState("todos");
  const [pagina, setPagina] = useState(1);

  // Columnas UT-35 condicionales: no ensucian la tabla si no hay datos.
  const mostrarDocumento = useMemo(
    () => ajustes.some((a) => a.id_documento !== null),
    [ajustes],
  );
  const mostrarImpacto = useMemo(
    () => ajustes.some((a) => a.impacto !== null),
    [ajustes],
  );

  // Unión de catálogos + motivos presentes en los datos, deduplicada y
  // ordenada alfabéticamente (locale español para respetar tildes).
  const motivosDisponibles = useMemo(() => {
    const set = new Set<string>();
    MOTIVOS_AJUSTE.forEach((m) => set.add(m));
    MOTIVOS_AJUSTE_ESPECIAL.forEach((m) => set.add(m));
    for (const a of ajustes) set.add(a.motivo);
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [ajustes]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return ajustes
      .filter(
        (a) =>
          !q ||
          a.producto.toLowerCase().includes(q) ||
          a.detalle.toLowerCase().includes(q),
      )
      .filter((a) => motivo === "todos" || a.motivo === motivo);
  }, [ajustes, busqueda, motivo]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA,
  );

  // Para el colSpan del estado vacío; varía si las columnas UT-35 aparecen.
  const columnas =
    7 + (mostrarDocumento ? 1 : 0) + (mostrarImpacto ? 1 : 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por producto o marca…"
            className="pl-9"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setPagina(1);
            }}
            aria-label="Buscar ajustes"
          />
        </div>
        <Select
          className="w-auto min-w-56"
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            setPagina(1);
          }}
          aria-label="Filtrar por motivo"
        >
          <option value="todos">Todos los motivos</option>
          {motivosDisponibles.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              {mostrarDocumento && (
                <th className="px-4 py-3 font-medium">Doc.</th>
              )}
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">
                Stock anterior
              </th>
              <th className="px-4 py-3 text-right font-medium">Diferencia</th>
              <th className="px-4 py-3 text-right font-medium">
                Stock resultante
              </th>
              <th className="px-4 py-3 font-medium">Motivo</th>
              {mostrarImpacto && (
                <th className="px-4 py-3 text-right font-medium">Impacto</th>
              )}
              <th className="px-4 py-3 font-medium">Responsable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visibles.length === 0 && (
              <tr>
                <td
                  colSpan={columnas}
                  className="px-4 py-10 text-center text-muted"
                >
                  No se encontraron ajustes con esos filtros.
                </td>
              </tr>
            )}
            {visibles.map((a) => (
              <tr key={a.id_ajuste} className="hover:bg-slate-50">
                {mostrarDocumento && (
                  <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-muted">
                    {a.id_documento === null ? "—" : `#${a.id_documento}`}
                  </td>
                )}
              <td className="px-4 py-3 font-mono whitespace-nowrap text-muted">
                <div
                  className="leading-tight"
                  title={`${fmtDia.format(new Date(a.fecha))} · ${fmtHora.format(new Date(a.fecha))}`}
                >
                  <div>{fmtDia.format(new Date(a.fecha))}</div>
                  <div className="text-[11px] text-slate-400">
                    {fmtHora.format(new Date(a.fecha))}
                  </div>
                </div>
              </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{a.producto}</div>
                  {a.detalle && (
                    <div className="text-xs text-muted">{a.detalle}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {a.stock_anterior}
                </td>
                <td
                  className={cn(
                    "px-4 py-3 text-right font-mono font-semibold",
                    a.diferencia > 0 ? "text-success" : "text-danger",
                  )}
                  title={
                    a.diferencia > 0
                      ? "Sobrante: había más de lo registrado"
                      : "Faltante: había menos de lo registrado"
                  }
                >
                  {a.diferencia > 0 ? "+" : "−"}
                  {Math.abs(a.diferencia)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                  {a.stock_fisico}
                </td>
                <td className="px-4 py-3">
                  {a.motivo}
                  {a.observaciones && (
                    <div
                      className="max-w-64 truncate text-xs text-muted"
                      title={a.observaciones}
                    >
                      {a.observaciones}
                    </div>
                  )}
                </td>
                {mostrarImpacto && (
                  <td className="px-4 py-3 text-right font-mono">
                    {a.impacto === null ? (
                      <span className="text-muted">—</span>
                    ) : a.costo_unitario === null ? (
                      <span
                        className="text-xs text-muted"
                        title="El producto no tenía proveedor asociado al momento del ajuste"
                      >
                        Sin costo
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "font-semibold",
                          a.impacto > 0
                            ? "text-success"
                            : a.impacto < 0
                              ? "text-danger"
                              : "text-muted",
                        )}
                      >
                        {a.impacto > 0 ? "+" : a.impacto < 0 ? "−" : ""}
                        {formatSoles(Math.abs(a.impacto))}
                      </span>
                    )}
                  </td>
                )}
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
            : `Mostrando ${(paginaActual - 1) * POR_PAGINA + 1}–${Math.min(
                paginaActual * POR_PAGINA,
                filtrados.length,
              )} de ${filtrados.length} ajustes`}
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