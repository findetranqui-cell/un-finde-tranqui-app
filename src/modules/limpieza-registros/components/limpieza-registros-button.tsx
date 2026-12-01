"use client";

import { useState } from "react";
import { ArchiveX, CheckSquare, Clock3, Loader2, RefreshCw, Square } from "lucide-react";
import { toast } from "sonner";
import type { CandidatoLimpieza, TipoRegistroLimpieza } from "@/modules/limpieza-registros/limpieza-registros.types";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";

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
  const [confirmando, setConfirmando] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [candidatos, setCandidatos] = useState<CandidatoLimpieza[]>([]);
  const [seleccionados, setSeleccionados] = useState<Set<number>>(new Set());
  const etiqueta = tipo === "producto" ? "productos" : "proveedores";
  const singular = tipo === "producto" ? "producto" : "proveedor";

  async function cargar() {
    setCargando(true);
    try {
      const res = await fetch(`/api/limpieza-registros?tipo=${tipo}`, { cache: "no-store" });
      const json: { data?: CandidatoLimpieza[]; error?: string } = await res.json();
      if (!res.ok) throw new Error(json.error ?? "No se pudieron consultar los registros");
      setCandidatos(Array.isArray(json.data) ? json.data : []);
      setSeleccionados(new Set());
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

  function cerrar() {
    if (!cargando && !eliminando && !confirmando) setAbierto(false);
  }

  function cambiarSeleccion(id: number, marcado: boolean) {
    setSeleccionados((actuales) => {
      const siguiente = new Set(actuales);
      if (marcado) siguiente.add(id); else siguiente.delete(id);
      return siguiente;
    });
  }

  const todosSeleccionados = candidatos.length > 0 && candidatos.every((candidato) => seleccionados.has(candidato.id_registro));

  function alternarTodos() {
    setSeleccionados(todosSeleccionados ? new Set() : new Set(candidatos.map((candidato) => candidato.id_registro)));
  }

  async function eliminarSeleccionados() {
    const ids = Array.from(seleccionados);
    if (ids.length === 0) return;
    setEliminando(true);
    try {
      const res = await fetch("/api/limpieza-registros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, ids_registro: ids }),
      });
      const json: { mensaje?: string; error?: string; cantidad?: number } = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "No se pudieron eliminar los registros");
      toast.success(json.mensaje ?? `${json.cantidad ?? ids.length} ${etiqueta} eliminados`);
      setConfirmando(false);
      await cargar();
      onSuccess?.();
    } catch (error) {
      toast.error((error as Error).message || "No se pudieron eliminar los registros");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={abrir}>
        <ArchiveX className="size-4" /> Limpieza de registros
      </Button>

      {abierto && (
        <Modal
          titulo={`Limpieza de ${etiqueta}`}
          onClose={cerrar}
          footer={<Button variant="secondary" onClick={cerrar} disabled={cargando || eliminando}>Cerrar</Button>}
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-slate-700">
              Solo aparecen {etiqueta} inactivos por más de {MESES_RETENCION} meses. Los seleccionados dejarán de aparecer en la operación, pero sus documentos históricos se conservarán.
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-900">
                {cargando ? "Buscando candidatos…" : `${candidatos.length} ${candidatos.length === 1 ? "candidato" : "candidatos"}`}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" className="h-8 px-3" onClick={alternarTodos} disabled={cargando || candidatos.length === 0}>
                  {todosSeleccionados ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                  {todosSeleccionados ? "Quitar selección" : "Seleccionar todos"}
                </Button>
                <Button variant="secondary" className="h-8 px-3" onClick={() => void cargar()} disabled={cargando || eliminando}>
                  {cargando ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Actualizar
                </Button>
              </div>
            </div>

            {cargando ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Consultando registros…</div>
            ) : candidatos.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
                No hay {etiqueta} que cumplan el plazo de limpieza.
              </div>
            ) : (
              <div className="max-h-[52vh] overflow-y-auto rounded-lg border border-border">
                <div className="divide-y divide-border">
                  {candidatos.map((candidato) => {
                    const marcado = seleccionados.has(candidato.id_registro);
                    return (
                      <label key={`${candidato.tipo}-${candidato.id_registro}`} className="flex cursor-pointer items-start gap-3 p-4 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={(event) => cambiarSeleccion(candidato.id_registro, event.target.checked)}
                          className="mt-1 size-4 accent-brand"
                          aria-label={`Seleccionar ${candidato.nombre}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-slate-900">{candidato.nombre}</span>
                          {candidato.detalle && <span className="block text-sm text-muted">{candidato.detalle}</span>}
                          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                            <span className="inline-flex items-center gap-1"><Clock3 className="size-3" /> Inactivo desde {fecha(candidato.fecha_baja)}</span>
                            <span>{tiempo(candidato.dias_inactivo)} inactivo</span>
                          </span>
                          {candidato.motivo && <span className="mt-1 block text-xs text-muted">Motivo de baja: {candidato.motivo}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-sm text-muted">{seleccionados.size} seleccionados</span>
              <Button variant="danger" onClick={() => setConfirmando(true)} disabled={seleccionados.size === 0 || cargando || eliminando}>
                Eliminar seleccionados
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {confirmando && (
        <Modal
          titulo="Confirmar eliminación"
          onClose={() => { if (!eliminando) setConfirmando(false); }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={eliminando}>No, volver</Button>
              <Button variant="danger" onClick={() => void eliminarSeleccionados()} disabled={eliminando}>
                {eliminando ? "Eliminando…" : "Sí, eliminar"}
              </Button>
            </>
          }
        >
          <p className="text-slate-700">
            Vas a eliminar {seleccionados.size === 1 ? `este ${singular}` : `estos ${seleccionados.size} ${etiqueta}`}. ¿Estás seguro?
          </p>
          <p className="mt-3 text-sm text-muted">Los documentos históricos se conservarán.</p>
        </Modal>
      )}
    </>
  );
}
