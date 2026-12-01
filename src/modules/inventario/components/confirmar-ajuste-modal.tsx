"use client";

import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import type { MotivoAjusteEspecial } from "@/modules/inventario/inventario.schema";
import { cn, formatNumber, formatSoles } from "@/shared/utils";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";

export interface FilaConfirmacion {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_teorico: number;
  stock_fisico: number;
  diferencia: number;
  costo_unitario: number | null;
  proveedores_count: number;
  impacto: number;
  motivo: MotivoAjusteEspecial;
}

/**
 * Ventana de confirmación del ajuste especial (UT-35 · CA 7, 8, 9).
 *
 * Muestra:
 *   - Sección "Ingresos" (+): productos cuyo conteo físico supera al teórico.
 *   - Sección "Salidas" (−): productos cuyo conteo físico es menor.
 *   - Totales por sección y **impacto neto** (con signo).
 *
 * Botones:
 *   - "Cancelar / Regresar" → cierra el modal SIN tocar el formulario
 *     (CA 8: los datos digitados se conservan).
 *   - "Sí, aplicar al Kardex" → dispara el POST en lote (CA 9). El padre
 *     maneja `enviando` y en caso de error mantiene el modal abierto para
 *     que el usuario corrija.
 */
export function ConfirmarAjusteModal({
  filas,
  impactoNeto,
  enviando,
  onCancelar,
  onConfirmar,
}: {
  filas: FilaConfirmacion[];
  impactoNeto: number;
  enviando: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const ingresos = filas.filter((f) => f.diferencia > 0);
  const salidas = filas.filter((f) => f.diferencia < 0);
  const totalIngresos = ingresos.reduce((sum, f) => sum + f.impacto, 0);
  const totalSalidas = salidas.reduce((sum, f) => sum + f.impacto, 0);
  const haySinCosto = filas.some((f) => f.costo_unitario === null);

  return (
    <Modal
      titulo="Confirmar ajuste especial"
      maxAncho="max-w-3xl"
      onClose={() => {
        if (!enviando) onCancelar();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onCancelar} disabled={enviando}>
            Cancelar / Regresar
          </Button>
          <Button onClick={onConfirmar} disabled={enviando}>
            {enviando ? "Aplicando…" : "Sí, aplicar al Kardex"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="info" title="Revisa el desglose antes de confirmar">
          Se generarán {filas.length}{" "}
          {filas.length === 1 ? "línea" : "líneas"} en el Kardex. Si algo no
          cuadra, usa «Cancelar / Regresar» para volver al formulario sin perder
          los datos.
        </Alert>

        {ingresos.length > 0 && (
          <section>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-success">
              <ArrowDownToLine className="size-4" /> Ingresos (sobrantes) ·{" "}
              {ingresos.length}
            </h3>
            <Tabla filas={ingresos} signo="+" />
          </section>
        )}

        {salidas.length > 0 && (
          <section>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger">
              <ArrowUpFromLine className="size-4" /> Salidas (faltantes) ·{" "}
              {salidas.length}
            </h3>
            <Tabla filas={salidas} signo="−" />
          </section>
        )}

        <div className="rounded-md border border-border bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Resumen
              label="Total ingresos"
              valor={formatSoles(totalIngresos)}
              tono="success"
            />
            <Resumen
              label="Total salidas"
              valor={formatSoles(Math.abs(totalSalidas))}
              tono="danger"
            />
            <Resumen
              label="Impacto neto"
              valor={`${impactoNeto > 0 ? "+" : impactoNeto < 0 ? "−" : ""}${formatSoles(Math.abs(impactoNeto))}`}
              tono={
                impactoNeto > 0
                  ? "success"
                  : impactoNeto < 0
                    ? "danger"
                    : "neutral"
              }
              destacado
            />
          </div>
          {haySinCosto && (
          <p className="mt-3 text-xs text-muted">
            El costo unitario es el promedio de los precios de compra de todos los
            proveedores de cada producto.
          </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Tabla({
  filas,
  signo,
}: {
  filas: FilaConfirmacion[];
  signo: "+" | "−";
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Producto</th>
            <th className="px-3 py-2 text-right font-medium">Stock</th>
            <th className="px-3 py-2 text-right font-medium">Ajuste</th>
            <th className="px-3 py-2 font-medium">Motivo</th>
            <th className="px-3 py-2 text-right font-medium">Impacto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {filas.map((f) => (
            <tr key={f.id_producto}>
              <td className="px-3 py-2">
                <p className="font-medium text-slate-900">{f.nombre}</p>
                <p className="text-xs text-muted">{f.capacidad}</p>
              </td>
              <td className="px-3 py-2 text-right font-mono text-muted">
                {formatNumber(f.stock_teorico)} → {formatNumber(f.stock_fisico)}
              </td>
              <td className="px-3 py-2 text-right font-mono font-semibold">
                <span
                  className={signo === "+" ? "text-success" : "text-danger"}
                >
                  {signo}
                  {Math.abs(f.diferencia)}
                </span>
              </td>
              <td className="px-3 py-2 text-muted">{f.motivo}</td>
              <td className="px-3 py-2 text-right font-mono">
                {f.costo_unitario === null ? (
                  <span className="text-muted">Sin costo</span>
                ) : (
                  <span
                    className={signo === "+" ? "text-success" : "text-danger"}
                  >
                    {signo}
                    {formatSoles(Math.abs(f.impacto))}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Resumen({
  label,
  valor,
  tono,
  destacado,
}: {
  label: string;
  valor: string;
  tono: "success" | "danger" | "neutral";
  destacado?: boolean;
}) {
  const color = {
    success: "text-success",
    danger: "text-danger",
    neutral: "text-muted",
  }[tono];

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={cn(
          "font-mono font-semibold",
          destacado ? "text-lg" : "text-base",
          color,
        )}
      >
        {valor}
      </p>
    </div>
  );
}