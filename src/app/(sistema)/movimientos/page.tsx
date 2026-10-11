import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getMovimientos, getProductos } from "@/lib/data";
import { formatFecha } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";

export const metadata: Metadata = { title: "Movimientos" };

// Historial básico. UT-31 (filtros) queda para un sprint siguiente.
export default async function MovimientosPage() {
  const [{ total, filas: recientes }, productos] = await Promise.all([getMovimientos(25), getProductos()]);
  const nombre = (id: number) => productos.find((p) => p.id_producto === id)?.nombre ?? `#${id}`;

  return (
    <>
      <PageHeader
        title="Movimientos de inventario"
        subtitle={`Últimos ${recientes.length} de ${total} movimientos registrados`}
        action={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/entradas/nueva">Registrar compra</LinkButton>
            <LinkButton href="/movimientos/nuevo" variant="secondary"><Plus className="size-4" /> Registrar salida</LinkButton>
          </div>
        }
      />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 text-right font-medium">Cantidad</th>
              <th className="px-4 py-3 font-medium">Motivo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {recientes.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">
                  Aún no hay movimientos registrados.
                </td>
              </tr>
            )}
            {recientes.map((m) => (
              <tr key={m.id_movimiento} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-muted">{formatFecha(m.fecha)}</td>
                <td className="px-4 py-3">
                  {m.tipo === "entrada" ? (
                    <StatusPill tone="success">Entrada</StatusPill>
                  ) : (
                    <StatusPill tone="info">Salida</StatusPill>
                  )}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">{nombre(m.id_producto)}</td>
                <td className="px-4 py-3 text-right font-mono">
                  {m.tipo === "entrada" ? "+" : "−"}
                  {m.cantidad}
                </td>
                <td className="px-4 py-3 text-muted">{m.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
