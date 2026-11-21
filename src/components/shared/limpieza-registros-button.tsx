"use client";

import { useState } from "react";
import { ArchiveX, Clock3, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { CandidatoLimpieza, TipoRegistroLimpieza } from "@/lib/types";
import { MOTIVOS_BAJA_PRODUCTO, MOTIVOS_BAJA_PROVEEDOR } from "@/lib/validations";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { MotivoModal } from "@/components/shared/motivo-modal";

const MESES_RETENCION = 2;

function fecha(value: string) {
  return new Intl.DateTimeFormat("es-PE", { dateStyle: "medium" }).format(new Date(value));
}

function tiempo(dias: number) {
  const meses = Math.floor(dias / 30);
  const restantes = dias % 30;
  if (!meses) return `${dias} días`;
  return `${meses} ${meses === 1 ? "mes" : "meses"}${restantes ? ` y ${restantes} días` : ""}`;
}

export function LimpiezaRegistrosButton({
  tipo,
  onSuccess,
}: {
  tipo: TipoRegistroLimpieza;
  onSuccess?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const [candidatos, setCandidatos] = useState<CandidatoLimpieza[]>([]);
  const [seleccionado, setSeleccionado] = useState<CandidatoLimpieza | null>(null);
  const etiqueta = tipo === "producto" ? "productos" : "proveedores";
  const singular = tipo === "producto" ? "producto" : "proveedor";

  async function cargar() {
    setCargando(true);
    try {
      const res = await fetch(`/api/limpieza-registros?tipo=${tipo}`, { cache: "no-store" });
      const json: { data?: CandidatoLimpieza[]; error?: string } = await res.json();
      if (!res.ok) throw new Error(json.error ?? "No se pudieron consultar los registros");
      setCandidatos(Array.isArray(json.data) ? json.data : []);
    } catch (error) {
      toast.error((error as Error).message || "No se pudieron consultar los registros");
    } finally {
      setCargando(false);
    }
  }

  function abrir() {
    setAbierto(true);
    void cargar();
  }

  async function confirmar(motivo: string) {
    if (!seleccionado) return;
    setActualizando(true);
    const res = await fetch("/api/limpieza-registros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo, id_registro: seleccionado.id_registro, motivo }),
    });
    const json: { mensaje?: string; error?: string } = await res.json().catch(() => ({}));
    setActualizando(false);
    if (!res.ok) throw new Error(json.error ?? "No se pudo depurar el registro");
    toast.success(json.mensaje ?? `${singular} ocultado correctamente`);
    setSeleccionado(null);
    await cargar();
    onSuccess?.();
  }

  return (
    <>
      <Button variant="secondary" onClick={abrir}>
        <ArchiveX className="size-4" /> Limpieza de registros
      </Button>

      {abierto && (
        <Modal
          titulo={`Limpieza de ${etiqueta}`}
          onClose={() => { if (!actualizando) setAbierto(false); }}
          footer={
            <Button variant="secondary" onClick={() => setAbierto(false)} disabled={actualizando}>
              Cerrar
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-slate-700">
              Solo aparecen {etiqueta} inactivos por más de {MESES_RETENCION} meses. Depurar los oculta de la operación, pero conserva su historial.
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-900">
                {cargando ? "Buscando candidatos…" : `${candidatos.length} ${candidatos.length === 1 ? "candidato" : "candidatos"}`}
              </p>
              <Button variant="secondary" className="h-8 px-3" onClick={() => void cargar()} disabled={cargando}>
                {cargando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Actualizar
              </Button>
            </div>

            {cargando ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Consultando registros…</div>
            ) : candidatos.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
                No hay {etiqueta} que cumplan el plazo de depuración.
              </div>
            ) : (
              <div className="max-h-[52vh] overflow-y-auto rounded-lg border border-border">
                <div className="divide-y divide-border">
                  {candidatos.map((candidato) => (
                    <div key={`${candidato.tipo}-${candidato.id_registro}`} className="flex flex-wrap items-center justify-between gap-4 p-4">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">{candidato.nombre}</p>
                        {candidato.detalle && <p className="text-sm text-muted">{candidato.detalle}</p>}
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                          <span className="inline-flex items-center gap-1"><Clock3 className="size-3" /> Inactivo desde {fecha(candidato.fecha_baja)}</span>
                          <span>{tiempo(candidato.dias_inactivo)} inactivo</span>
                        </div>
                        {candidato.motivo && <p className="mt-1 text-xs text-muted">Motivo de baja: {candidato.motivo}</p>}
                      </div>
                      <Button variant="danger" className="shrink-0" onClick={() => setSeleccionado(candidato)} disabled={actualizando}>
                        Depurar {singular}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {seleccionado && (
        <MotivoModal
          titulo={`Depurar ${singular}`}
          descripcion={
            <div className="space-y-2">
              <p>{singular[0].toUpperCase() + singular.slice(1)}: <strong>{seleccionado.nombre}</strong></p>
              <p>El registro dejará de aparecer en el sistema. Su historial se conservará para consultas y documentos anteriores.</p>
            </div>
          }
          motivos={tipo === "producto" ? MOTIVOS_BAJA_PRODUCTO : MOTIVOS_BAJA_PROVEEDOR}
          etiquetaMotivo="Motivo de la depuración"
          textoConfirmar="Ocultar registro"
          tonoBoton="danger"
          onConfirmar={confirmar}
          onClose={() => setSeleccionado(null)}
        />
      )}
    </>
  );
}
