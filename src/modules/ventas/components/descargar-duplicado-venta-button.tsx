"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { VentaConDetalle } from "@/modules/ventas/ventas.types";
import { descargarDuplicadoVenta } from "@/modules/ventas/venta-pdf";

/** Acción de documento: descarga una copia, no crea una nueva venta. */
export function DescargarDuplicadoVentaButton({ idVenta }: { idVenta: number }) {
  const [cargando, setCargando] = useState(false);

  async function descargar() {
    if (cargando) return;
    setCargando(true);
    try {
      const respuesta = await fetch(`/api/ventas/${idVenta}`);
      const json: { data?: VentaConDetalle; error?: string } = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar la venta");
      descargarDuplicadoVenta(json.data);
      toast.success("Duplicado descargado", { description: "La copia PDF está lista para imprimir o compartir." });
    } catch (error) {
      toast.error((error as Error).message || "No se pudo generar el duplicado");
    } finally {
      setCargando(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void descargar()}
      disabled={cargando}
      className="inline-flex size-7 items-center justify-center rounded-md text-brand hover:bg-brand-tint hover:text-brand-hover disabled:pointer-events-none disabled:opacity-50"
      title="Descargar boleta"
      aria-label="Descargar boleta"
      aria-busy={cargando}
    >
      {cargando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
    </button>
  );
}
