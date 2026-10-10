"use client";

import { useEffect, useState } from "react";
import type { VentaConDetalle } from "@/lib/types";
import { cn, formatFecha, formatSoles } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Alert } from "@/components/ui/alert";

/**
 * Modal de solo-lectura con el detalle completo de una venta.
 * Se pide al endpoint `GET /api/ventas/:id` para asegurar datos frescos.
 *
 * Para ventas anuladas o editadas, las líneas conservan su estado y se
 * muestran todas (activas y anuladas) con una marca visual en las anuladas.
 * Esto permite ver el historial sin perder información de lo que se vendió.
 */
export function DetalleVentaModal({
  idVenta,
  onClose,
}: {
  idVenta: number;
  onClose: () => void;
}) {
  const [venta, setVenta] = useState<VentaConDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/ventas/${idVenta}`, { signal: ctrl.signal });
        const json: { data?: VentaConDetalle; error?: string } = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudo cargar la venta");
        setVenta(json.data ?? null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setCargando(false);
      }
    })();
    return () => ctrl.abort();
  }, [idVenta]);

  const titulo = obtenerTitulo(venta, idVenta);
  const clienteLinea = obtenerClienteLinea(venta);

  return (
    <Modal
      titulo={`Detalle de la venta ${titulo}`}
      maxAncho="max-w-2xl"
      onClose={onClose}
      footer={<Button variant="secondary" onClick={onClose}>Cerrar</Button>}
    >
      {cargando && <p className="text-sm text-muted">Cargando…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {venta && (
        <div className="space-y-4">
          {venta.estado === "anulado" && (
            <Alert tone="danger" title="Venta anulada">
              {venta.motivo_anulacion ?? "Sin motivo registrado."}
              {venta.fecha_anulacion ? ` · ${formatFecha(venta.fecha_anulacion)}` : ""}
            </Alert>
          )}

          <div className="grid gap-3 md:grid-cols-3">
            <Dato label="Fecha" valor={formatFecha(venta.fecha)} />
            <Dato label="Cliente" valor={clienteLinea} />
            <Dato label="Forma de pago" valor={venta.forma_pago.replace("_", " / ")} />
          </div>

          {venta.observacion && <Dato label="Observación" valor={venta.observacion} />}

          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Producto</th>
                  <th className="px-4 py-2 text-right font-medium">Cant.</th>
                  <th className="px-4 py-2 text-right font-medium">Precio</th>
                  <th className="px-4 py-2 text-right font-medium">Desc.</th>
                  <th className="px-4 py-2 text-right font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {venta.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-muted">
                      Sin líneas registradas.
                    </td>
                  </tr>
                )}
                {venta.items.map((it) => (
                  <tr
                    key={it.id_detalle_venta}
                    className={cn(it.estado === "anulado" && "text-muted")}
                  >
                    <td className="px-4 py-2 font-medium">
                      <span className={cn(it.estado === "anulado" && "line-through decoration-slate-300")}>
                        {it.nombre_producto ?? `#${it.id_producto}`}
                      </span>
                      {it.estado === "anulado" && (
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                          anulada
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{it.cantidad}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(it.precio_unitario)}</td>
                    <td className="px-4 py-2 text-right font-mono">
                      {Number(it.descuento_pct) ? `${it.descuento_pct}%` : "—"}
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-md border border-border bg-slate-50 p-4">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Dato label="Subtotal" valor={formatSoles(venta.subtotal)} mono />
              <Dato label="IGV (18%)" valor={formatSoles(venta.igv)} mono />
              <Dato label="ISC" valor={formatSoles(venta.isc)} mono />
              <Dato label="Total" valor={formatSoles(venta.total)} mono strong />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-border pt-3">
            <Dato label="Estado" valor={venta.estado === "activo" ? "Activa" : "Anulada"} />
            {venta.estado === "activo"
              ? <StatusPill tone="success">Activa</StatusPill>
              : <StatusPill tone="danger">Anulada</StatusPill>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Devuelve "B001-00000042" o "Venta #id" como fallback. */
function obtenerTitulo(v: VentaConDetalle | null, idVenta: number): string {
  if (!v) return `#${idVenta}`;
  if (v.serie_correlativo) return v.serie_correlativo;
  if (v.serie && v.correlativo) return `${v.serie}-${v.correlativo}`;
  return `#${idVenta}`;
}

/**
 * Devuelve "Nombre · DNI 123", "DNI 123" o "Cliente Vario".
 * SUNAT llama "Cliente Vario" a las ventas sin comprador identificado
 * (Reglamento de Comprobantes de Pago). Se usa el mismo término en todo
 * el sistema — listado, detalle y formulario — para no confundir al cajero.
 */
function obtenerClienteLinea(v: VentaConDetalle | null): string {
  if (!v) return "—";
  const nombre = v.cliente_nombre;
  const documento = v.cliente_documento
    ? `${v.tipo_doc_cliente ?? "Doc"} ${v.cliente_documento}`
    : null;
  if (nombre && documento) return `${nombre} · ${documento}`;
  if (nombre) return nombre;
  if (documento) return documento;
  return "Cliente Vario";
}

function Dato({
  label,
  valor,
  mono = false,
  strong = false,
}: {
  label: string;
  valor: string;
  mono?: boolean;
  strong?: boolean;
}) {
  return (
    <div>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-0.5 ${mono ? "font-mono" : ""} ${strong ? "font-semibold text-navy" : "text-slate-900"}`}>
        {valor}
      </div>
    </div>
  );
}
