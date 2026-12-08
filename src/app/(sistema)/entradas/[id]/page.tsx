import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { tienePermiso } from "@/modules/auth/permisos";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getEntrada } from "@/modules/entradas/entradas.queries";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { StatusPill } from "@/shared/ui/status-pill";
import { AnularEntradaButton } from "@/modules/entradas/components/anular-entrada-button";

export const metadata: Metadata = { title: "Detalle de compra" };

type Props = { params: Promise<{ id: string }> };

export default async function EntradaDetallePage({ params }: Props) {
  const usuario = await requerirAccesoPagina("compras:ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const entrada = await getEntrada(id);
  if (!entrada) notFound();

  // Ajuste de roles: el botón de anular solo aparece si la compra está
  // registrada Y el usuario puede anularla (todas, o la suya propia).
  // El endpoint y la RPC anular_entrada revalidan la misma regla.
  const puedeAnular =
    entrada.estado === "registrada" &&
    (tienePermiso(usuario.rol, "compras:anular_todas") ||
      (tienePermiso(usuario.rol, "compras:anular_propias") &&
        entrada.id_usuario === usuario.id_usuario));

  const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium" }).format(
    new Date(`${entrada.fecha_documento.slice(0, 10)}T12:00:00`),
  );

  return (
    <>
      <PageHeader
        title={`Compra #${entrada.id_entrada}`}
        subtitle={`${fecha} · ${entrada.proveedor?.nombre ?? `Proveedor #${entrada.id_proveedor}`}`}
        action={
          <LinkButton href="/entradas" variant="secondary">
            <ArrowLeft className="size-4" /> Volver a compras
          </LinkButton>
        }
      />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Documento" />
          <div className="grid gap-4 p-5 text-sm md:grid-cols-4">
            <div><p className="text-xs text-muted">Tipo</p><p className="font-medium capitalize">{entrada.tipo_documento}</p></div>
            <div><p className="text-xs text-muted">Número</p><p className="font-mono">{entrada.serie && entrada.numero ? `${entrada.serie}-${entrada.numero}` : "Sin número"}</p></div>
            <div><p className="text-xs text-muted">Estado</p><StatusPill tone={entrada.estado === "registrada" ? "success" : "danger"}>{entrada.estado === "registrada" ? "Registrada" : "Anulada"}</StatusPill></div>
            <div><p className="text-xs text-muted">Total</p><p className="font-mono text-lg font-semibold text-navy">S/ {entrada.total.toFixed(2)}</p></div>
          </div>
          {entrada.observacion && <p className="border-t border-border px-5 py-3 text-sm text-muted">{entrada.observacion}</p>}
        </Card>

        <Card className="overflow-x-auto">
          <CardHeader title="Productos recibidos" />
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 text-right font-medium">Cantidad</th>
                <th className="px-4 py-3 text-right font-medium">Precio unitario</th>
                <th className="px-4 py-3 text-right font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(entrada.detalle_entrada ?? []).map((d) => (
                <tr key={d.id_detalle}>
                  <td className="px-4 py-3 font-medium">{d.producto_nombre ?? d.producto?.nombre ?? `Producto #${d.id_producto}`}</td>
                  <td className="px-4 py-3 text-right font-mono">{d.cantidad}</td>
                  <td className="px-4 py-3 text-right font-mono">S/ {d.precio_compra.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right font-mono">S/ {d.subtotal.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-slate-50">
              <tr><td colSpan={3} className="px-4 py-3 text-right font-semibold">Subtotal</td><td className="px-4 py-3 text-right font-mono font-semibold">S/ {entrada.subtotal.toFixed(2)}</td></tr>
              <tr><td colSpan={3} className="px-4 py-3 text-right text-muted">IGV</td><td className="px-4 py-3 text-right font-mono">S/ {entrada.igv.toFixed(2)}</td></tr>
              <tr><td colSpan={3} className="px-4 py-3 text-right font-semibold text-navy">Total</td><td className="px-4 py-3 text-right font-mono font-bold text-navy">S/ {entrada.total.toFixed(2)}</td></tr>
            </tfoot>
          </table>
        </Card>

        {puedeAnular && (
          <div className="flex justify-end">
            <AnularEntradaButton id={entrada.id_entrada} />
          </div>
        )}
        {entrada.estado === "anulada" && entrada.motivo_anulacion && (
          <p className="rounded-lg bg-red-50 p-4 text-sm text-danger">Motivo de anulación: {entrada.motivo_anulacion}</p>
        )}
      </div>
    </>
  );
}