"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PackageSearch, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  MOTIVOS_AJUSTE_ESPECIAL,
  type AjusteEspecialInput,
  type MotivoAjusteEspecial,
} from "@/lib/validations";
import { cn, formatNumber, formatSoles } from "@/lib/utils";
import {
  Field,
  FormSection,
  Input,
  Select,
  Textarea,
} from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill } from "@/components/ui/status-pill";
import {
  ProductoAutocomplete,
  type ProductoAjuste,
} from "./producto-autocomplete";
import {
  ConfirmarAjusteModal,
  type FilaConfirmacion,
} from "./confirmar-ajuste-modal";

interface Row {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_teorico: number;
  costo_unitario: number | null;
  stock_fisico: number | "";
  motivo: MotivoAjusteEspecial | "";
}

function diferencia(row: Row): number | null {
  if (row.stock_fisico === "" || !Number.isFinite(row.stock_fisico)) return null;
  return row.stock_fisico - row.stock_teorico;
}

function impacto(row: Row): number | null {
  const d = diferencia(row);
  if (d === null) return null;
  return d * (row.costo_unitario ?? 0);
}

/**
 * UT-35 · Formulario de ajuste especial multiproducto.
 *
 * Flujo:
 *   1) El supervisor busca un producto en `ProductoAutocomplete` y lo
 *      selecciona. Se inserta una fila con stock_teórico y costo unitario
 *      (CA 1).
 *   2) Ingresa el conteo físico. La diferencia (±) y el impacto se calculan
 *      en vivo (CA 2 y CA 5).
 *   3) Selecciona un motivo formal por fila. Sin motivo y con diferencia ≠ 0
 *      se bloquea la confirmación (CA 4).
 *   4) Las filas con diferencia = 0 se muestran como "Sin variación" y se
 *      omiten del payload (CA 6).
 *   5) Al hacer clic en "Aplicar ajuste general" se abre el modal de
 *      confirmación con el desglose (CA 7). Cancelar preserva el formulario
 *      (CA 8). Confirmar dispara POST /api/ajustes (CA 9).
 */
export function AjusteEspecialForm({
  productos,
  usuario,
}: {
  productos: ProductoAjuste[];
  usuario: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [observacion, setObservacion] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const idsYaAgregados = useMemo(
    () => rows.map((r) => r.id_producto),
    [rows],
  );

  const filasProcesables = useMemo(
    () =>
      rows.filter((r) => {
        const d = diferencia(r);
        return d !== null && d !== 0;
      }),
    [rows],
  );

  const filasSinVariacion = useMemo(
    () => rows.filter((r) => diferencia(r) === 0),
    [rows],
  );

  const filasSinConteo = useMemo(
    () =>
      rows.filter(
        (r) => r.stock_fisico === "" || !Number.isFinite(r.stock_fisico),
      ),
    [rows],
  );

  const impactoNeto = useMemo(
    () => filasProcesables.reduce((sum, r) => sum + (impacto(r) ?? 0), 0),
    [filasProcesables],
  );

  const errores = useMemo(() => {
    const map = new Map<number, { stock_fisico?: string; motivo?: string }>();
    for (const r of rows) {
      const errs: { stock_fisico?: string; motivo?: string } = {};

      if (r.stock_fisico !== "") {
        if (!Number.isInteger(r.stock_fisico)) {
          errs.stock_fisico = "El stock físico debe ser un número entero";
        } else if (r.stock_fisico < 0) {
          errs.stock_fisico =
            "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema";
        }
      }

      const d = diferencia(r);
      if (d !== null && d !== 0 && !r.motivo) {
        errs.motivo =
          "Debe seleccionar un motivo de ajuste válido para cada producto afectado";
      }

      if (errs.stock_fisico || errs.motivo) map.set(r.id_producto, errs);
    }
    return map;
  }, [rows]);

  const hayErrores = errores.size > 0;

  function agregar(producto: ProductoAjuste) {
    setRows((prev) => [
      ...prev,
      {
        id_producto: producto.id_producto,
        nombre: producto.nombre,
        capacidad: producto.capacidad,
        stock_teorico: producto.stock_teorico,
        costo_unitario: producto.costo_unitario,
        stock_fisico: "",
        motivo: "",
      },
    ]);
  }

  function quitar(idProducto: number) {
    setRows((prev) => prev.filter((r) => r.id_producto !== idProducto));
  }

  function actualizar(idProducto: number, patch: Partial<Row>) {
    setRows((prev) =>
      prev.map((r) => (r.id_producto === idProducto ? { ...r, ...patch } : r)),
    );
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (filasProcesables.length === 0) {
      toast.warning("Agrega al menos un producto con diferencia para aplicar");
      return;
    }
    if (filasSinConteo.length > 0) {
      toast.warning(
        "Completa el conteo físico de todos los productos o quita las filas que no apliquen",
      );
      return;
    }
    if (hayErrores) {
      toast.warning("Revisa los campos marcados en rojo");
      return;
    }
    setConfirmando(true);
  }

  async function aplicar() {
    const items = filasProcesables.map((r) => ({
      id_producto: r.id_producto,
      stock_fisico: Number(r.stock_fisico),
      motivo: r.motivo as MotivoAjusteEspecial,
    }));
    const payload: AjusteEspecialInput = {
      items,
      observacion: observacion.trim() || undefined,
    };

    setEnviando(true);
    try {
      const res = await fetch("/api/ajustes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error ?? `Error ${res.status} al aplicar el ajuste`);
        setEnviando(false);
        return;
      }
      toast.success(json.mensaje ?? "Ajuste especial aplicado");
      setConfirmando(false);
      setRows([]);
      setObservacion("");
      router.push("/ajustes");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
      setEnviando(false);
    }
  }

  const confirmacion: FilaConfirmacion[] = filasProcesables.map((r) => ({
    id_producto: r.id_producto,
    nombre: r.nombre,
    capacidad: r.capacidad,
    stock_teorico: r.stock_teorico,
    stock_fisico: Number(r.stock_fisico),
    diferencia: diferencia(r) ?? 0,
    costo_unitario: r.costo_unitario,
    impacto: impacto(r) ?? 0,
    motivo: r.motivo as MotivoAjusteEspecial,
  }));

  const haySinCosto = filasProcesables.some((r) => r.costo_unitario === null);
  const sinFilasProcesables = filasProcesables.length === 0;

  return (
    <Card className="p-6">
      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <FormSection title="Agregar producto">
          <Field
            label="Buscar producto"
            htmlFor="buscador-producto"
            hint="Escribe el nombre del producto y selecciónalo de la lista. Ingresa después el conteo físico por fila."
          >
            <ProductoAutocomplete
              productos={productos}
              idsYaAgregados={idsYaAgregados}
              onSeleccionar={agregar}
              disabled={enviando}
            />
          </Field>
        </FormSection>

        {rows.length === 0 ? (
          <EmptyState
            icon={<PackageSearch className="size-5" />}
            title="Aún no hay productos en el ajuste"
          >
            Usa el buscador de arriba para agregar productos.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 text-right font-medium">
                    Stock teórico
                  </th>
                  <th className="px-4 py-3 text-right font-medium">
                    Costo unit.
                  </th>
                  <th className="px-4 py-3 text-right font-medium">
                    Stock físico
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Ajuste</th>
                  <th className="px-4 py-3 font-medium">Motivo</th>
                  <th className="px-4 py-3 text-right font-medium">Impacto</th>
                  <th className="w-12 px-2 py-3" aria-label="Quitar" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const d = diferencia(r);
                  const imp = impacto(r);
                  const err = errores.get(r.id_producto);
                  const sinVariacion = d === 0;
                  return (
                    <tr
                      key={r.id_producto}
                      className={cn(
                        sinVariacion && "bg-slate-50/60 text-muted",
                      )}
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {r.nombre}
                        </p>
                        <p className="text-xs text-muted">{r.capacidad}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatNumber(r.stock_teorico)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {r.costo_unitario === null ? (
                          <span className="text-muted">Sin costo</span>
                        ) : (
                          formatSoles(r.costo_unitario)
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          className="w-24 text-right font-mono"
                          value={r.stock_fisico}
                          disabled={enviando}
                          aria-invalid={!!err?.stock_fisico}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const n = raw === "" ? NaN : Number(raw);
                            actualizar(r.id_producto, {
                              stock_fisico:
                                raw === ""
                                  ? ""
                                  : Number.isFinite(n)
                                    ? n
                                    : r.stock_fisico,
                            });
                          }}
                        />
                        {err?.stock_fisico && (
                          <p
                            className="mt-1 text-xs text-danger"
                            role="alert"
                          >
                            {err.stock_fisico}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {d === null ? (
                          <span className="text-muted">—</span>
                        ) : sinVariacion ? (
                          <StatusPill tone="neutral">Sin variación</StatusPill>
                        ) : d > 0 ? (
                          <span className="font-mono font-semibold text-success">
                            +{d}
                          </span>
                        ) : (
                          <span className="font-mono font-semibold text-danger">
                            −{Math.abs(d)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          className="w-52"
                          value={r.motivo}
                          disabled={enviando || sinVariacion}
                          aria-invalid={!!err?.motivo}
                          onChange={(e) =>
                            actualizar(r.id_producto, {
                              motivo: e.target
                                .value as MotivoAjusteEspecial | "",
                            })
                          }
                        >
                          <option value="">
                            {sinVariacion ? "No aplica" : "Selecciona…"}
                          </option>
                          {MOTIVOS_AJUSTE_ESPECIAL.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </Select>
                        {err?.motivo && (
                          <p
                            className="mt-1 text-xs text-danger"
                            role="alert"
                          >
                            {err.motivo}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {imp === null ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <span
                            className={cn(
                              "font-semibold",
                              imp > 0
                                ? "text-success"
                                : imp < 0
                                  ? "text-danger"
                                  : "text-muted",
                            )}
                          >
                            {imp > 0 ? "+" : imp < 0 ? "−" : ""}
                            {formatSoles(Math.abs(imp))}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-center">
                        <Button
                          variant="secondary"
                          className="h-8 px-2"
                          onClick={() => quitar(r.id_producto)}
                          disabled={enviando}
                          aria-label={`Quitar ${r.nombre}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filasSinVariacion.length > 0 && (
          <Alert tone="info">
            {filasSinVariacion.length === 1
              ? "1 producto tiene el conteo físico igual al teórico y se omitirá del Kardex."
              : `${filasSinVariacion.length} productos tienen el conteo físico igual al teórico y se omitirán del Kardex.`}
          </Alert>
        )}

        {haySinCosto && (
          <Alert tone="info">
            Algunos productos no tienen costo unitario registrado. Se aplicarán
            al Kardex pero no afectan el impacto financiero. Regístralos con una
            compra o desde la ficha del producto.
          </Alert>
        )}

        {rows.length > 0 && (
          <Field
            label="Observación"
            htmlFor="observacion"
            hint="Opcional. Se guarda en el documento de ajuste para auditoría."
          >
            <Textarea
              id="observacion"
              rows={2}
              maxLength={500}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              disabled={enviando}
            />
          </Field>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <div>
            <p className="text-xs text-muted">Responsable: {usuario}</p>
            <p className="text-sm">
              <span className="text-muted">Impacto neto:</span>{" "}
              <span
                className={cn(
                  "font-mono font-semibold",
                  impactoNeto > 0
                    ? "text-success"
                    : impactoNeto < 0
                      ? "text-danger"
                      : "text-muted",
                )}
              >
                {impactoNeto > 0 ? "+" : impactoNeto < 0 ? "−" : ""}
                {formatSoles(Math.abs(impactoNeto))}
              </span>{" "}
              <span className="text-xs text-muted">
                ({filasProcesables.length}{" "}
                {filasProcesables.length === 1 ? "línea" : "líneas"})
              </span>
            </p>
          </div>
          <div className="flex gap-3">
            <LinkButton href="/ajustes" variant="secondary">
              Cancelar
            </LinkButton>
            <Button
              type="submit"
              disabled={enviando || sinFilasProcesables}
            >
              Aplicar ajuste general
            </Button>
          </div>
        </div>
      </form>

      {confirmando && (
        <ConfirmarAjusteModal
          filas={confirmacion}
          impactoNeto={impactoNeto}
          enviando={enviando}
          onCancelar={() => {
            if (!enviando) setConfirmando(false);
          }}
          onConfirmar={aplicar}
        />
      )}
    </Card>
  );
}