"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Entrada } from "@/modules/entradas/entradas.types";
import { descargarEntradaPdf } from "@/modules/entradas/entrada-pdf";

/** Descarga el documento histórico de una compra sin modificarla. */
export function DescargarEntradaButton({ idEntrada }: { idEntrada: number }) {
  const [cargando, setCargando] = useState(false);

  async function descargar() {
    if (cargando) return;
    setCargando(true);
    try {
      const respuesta = await fetch(`/api/entradas/${idEntrada}`);
      const json: { data?: Entrada; error?: string } = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok || !json.data) throw new Error(json.error ?? "No se pudo cargar la compra");
      descargarEntradaPdf(json.data);
      toast.success("Documento descargado");
    } catch (error) {
      toast.error((error as Error).message || "No se pudo descargar el documento");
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
      title="Descargar documento de compra"
      aria-label="Descargar documento de compra"
      aria-busy={cargando}
    >
      {cargando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
    </button>
  );
}
