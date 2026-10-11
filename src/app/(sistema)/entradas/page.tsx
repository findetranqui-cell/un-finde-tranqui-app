import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { getEntradas } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import Link from "next/link";

export const metadata: Metadata = { title: "Compras" };

const documento = (tipo: string) => ({ factura: "Factura", boleta: "Boleta", guia: "Guía", otro: "Otro" }[tipo] ?? tipo);
const fechaDocumento = (fecha: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "short" }).format(new Date(`${fecha.slice(0, 10)}T12:00:00`));

export default async function EntradasPage() {
  const { total, filas } = await getEntradas(25);
  return (
    <>
      <PageHeader
        title="Compras e ingresos"
        subtitle={`Últimas ${filas.length} de ${total} compras registradas`}
        action={<LinkButton href="/entradas/nueva"><Plus className="size-4" /> Registrar compra</LinkButton>}
      />
      <Card className="overflow-x-auto">
        <div className="border-b border-border bg-blue-50 px-4 py-3 text-sm text-blue-900">
          El inventario ingresa mediante una compra documentada. Cada registro conserva proveedor, detalle, costo, usuario y movimientos asociados.
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Documento</th>
              <th className="px-4 py-3 font-medium">Proveedor</th>
              <th className="px-4 py-3 text-right font-medium">Subtotal</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filas.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">Aún no hay compras registradas.</td></tr>}
            {filas.map((e) => (
              <tr key={e.id_entrada} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-muted">{fechaDocumento(e.fecha_documento)}</td>
                <td className="px-4 py-3 font-medium text-slate-900"><Link href={`/entradas/${e.id_entrada}`} className="text-brand hover:underline">{documento(e.tipo_documento)}{e.serie && e.numero ? ` ${e.serie}-${e.numero}` : ""}</Link></td>
                <td className="px-4 py-3">{e.proveedor?.nombre ?? `Proveedor #${e.id_proveedor}`}</td>
                <td className="px-4 py-3 text-right font-mono">S/ {e.subtotal.toFixed(2)}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">S/ {e.total.toFixed(2)}</td>
                <td className="px-4 py-3"><StatusPill tone={e.estado === "registrada" ? "success" : "danger"}>{e.estado === "registrada" ? "Registrada" : "Anulada"}</StatusPill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
