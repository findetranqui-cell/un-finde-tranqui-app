import { Card, CardHeader } from "@/shared/ui/card";
import { formatFecha, formatNumber, formatSoles } from "@/shared/utils";
import type { FilaKardex } from "@/modules/kardex/kardex.types";
import type { ReactNode } from "react";

export function KardexTable({ filas, action }: { filas: FilaKardex[]; action?: ReactNode }) {
  const entradas = filas.reduce((sum, fila) => sum + fila.entrada, 0);
  const salidas = filas.reduce((sum, fila) => sum + fila.salida, 0);
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Kardex valorizado" action={<div className="flex items-center gap-3">{action}<span className="text-xs text-muted">{formatNumber(filas.length)} movimiento(s)</span></div>} />
      <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-sm"><thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-muted"><tr><th className="px-4 py-3 font-medium">Fecha y hora</th><th className="px-4 py-3 font-medium">N° documento</th><th className="px-4 py-3 font-medium">Detalle / motivo</th><th className="px-4 py-3 text-right font-medium">Entrada (cant.)</th><th className="px-4 py-3 text-right font-medium">Salida (cant.)</th><th className="px-4 py-3 text-right font-medium">Saldo físico</th><th className="px-4 py-3 text-right font-medium">Costo unitario (S/)</th><th className="px-4 py-3 text-right font-medium">Saldo valorizado (S/)</th></tr></thead><tbody className="divide-y divide-border">
        {filas.length === 0 && <tr><td colSpan={8} className="px-4 py-12 text-center text-muted">No hay movimientos para el producto y periodo seleccionados.</td></tr>}
        {filas.map((fila) => <tr key={fila.id_movimiento} className="hover:bg-slate-50"><td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">{formatFecha(fila.fecha)}</td><td className="px-4 py-3 font-mono text-xs font-medium text-navy">{fila.numero_documento || "—"}</td><td className="px-4 py-3 text-slate-700">{fila.detalle_motivo}</td><td className="px-4 py-3 text-right font-mono text-success">{fila.entrada ? `+${formatNumber(fila.entrada)}` : "—"}</td><td className="px-4 py-3 text-right font-mono text-danger">{fila.salida ? `−${formatNumber(fila.salida)}` : "—"}</td><td className="px-4 py-3 text-right font-mono font-semibold text-navy">{formatNumber(fila.saldo_fisico)}</td><td className="px-4 py-3 text-right font-mono">{formatSoles(fila.costo_unitario)}</td><td className="px-4 py-3 text-right font-mono font-semibold">{formatSoles(fila.saldo_valorizado)}</td></tr>)}
      </tbody><tfoot className="border-t-2 border-border bg-slate-50 font-semibold text-navy"><tr><td colSpan={3} className="px-4 py-3">Totales del periodo</td><td className="px-4 py-3 text-right font-mono text-success">+{formatNumber(entradas)}</td><td className="px-4 py-3 text-right font-mono text-danger">−{formatNumber(salidas)}</td><td colSpan={3} className="px-4 py-3 text-right text-xs text-muted">Los saldos se calculan en orden cronológico</td></tr></tfoot></table></div>
    </Card>
  );
}
