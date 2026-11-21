"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { VentaConDetalle } from "@/lib/types";
import { descargarDuplicadoVenta } from "@/lib/venta-pdf";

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
      className="inline-flex items-center gap-1 text-brand hover:text-brand-hover hover:underline disabled:pointer-events-none disabled:opacity-50"
      title="Descargar duplicado en PDF"
    >
      <Download className="size-3.5" aria-hidden />
      {cargando ? "Generando…" : "Descargar duplicado"}
    </button>
  );
}
