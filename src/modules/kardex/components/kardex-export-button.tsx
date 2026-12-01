"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/ui/button";
import { exportarKardexCsv, exportarKardexExcel, exportarKardexPdf } from "@/modules/kardex/exportacion-kardex";
import type { FilaKardex } from "@/modules/kardex/kardex.types";

type Props = { filasPeriodo: FilaKardex[]; filasHistorial: FilaKardex[]; producto: string; capacidad: string; desde?: string; hasta?: string };

export function KardexExportButton({ filasPeriodo, filasHistorial, producto, capacidad, desde, hasta }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!abierto) return; const cerrar = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setAbierto(false); }; document.addEventListener("mousedown", cerrar); return () => document.removeEventListener("mousedown", cerrar); }, [abierto]);
  async function exportar(formato: "csv" | "excel" | "pdf", alcance: "historial" | "periodo") {
    const filas = alcance === "historial" ? filasHistorial : filasPeriodo;
    if (filas.length === 0) { toast.warning("No hay movimientos para exportar en este alcance"); return; }
    setAbierto(false); setExportando(true);
    try {
      const argumentos = { filas, producto, capacidad, alcance, desde: alcance === "periodo" ? desde : undefined, hasta: alcance === "periodo" ? hasta : undefined } as const;
      if (formato === "csv") exportarKardexCsv(argumentos);
      else if (formato === "excel") await exportarKardexExcel(argumentos);
      else exportarKardexPdf(argumentos);
      toast.success(`Kardex exportado en ${formato === "excel" ? "Excel" : formato.toUpperCase()}`);
    } catch (error) { toast.error((error as Error).message || "No se pudo exportar el Kardex"); } finally { setExportando(false); }
  }
  return <div ref={ref} className="relative"><Button variant="secondary" onClick={() => setAbierto((value) => !value)} disabled={exportando}>{exportando ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} {exportando ? "Generando…" : "Exportar"}</Button>{abierto && <div className="absolute right-0 z-20 mt-1 w-72 overflow-hidden rounded-md border border-border bg-white shadow-lg"><p className="border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">Historial completo</p><button type="button" onClick={() => void exportar("csv", "historial")} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"><FileSpreadsheet className="size-4 text-success" /><span>CSV del historial</span></button><button type="button" onClick={() => void exportar("excel", "historial")} className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"><FileSpreadsheet className="size-4 text-success" /><span>Excel del historial (.xlsx)</span></button><button type="button" onClick={() => void exportar("pdf", "historial")} className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"><FileText className="size-4 text-danger" /><span>PDF del historial</span></button><p className="border-y border-border px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">Periodo consultado</p><button type="button" onClick={() => void exportar("csv", "periodo")} disabled={filasPeriodo.length === 0} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><FileSpreadsheet className="size-4 text-success" /><span>CSV del periodo</span></button><button type="button" onClick={() => void exportar("excel", "periodo")} disabled={filasPeriodo.length === 0} className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><FileSpreadsheet className="size-4 text-success" /><span>Excel del periodo (.xlsx)</span></button><button type="button" onClick={() => void exportar("pdf", "periodo")} disabled={filasPeriodo.length === 0} className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><FileText className="size-4 text-danger" /><span>PDF del periodo</span></button></div>}</div>;
}
