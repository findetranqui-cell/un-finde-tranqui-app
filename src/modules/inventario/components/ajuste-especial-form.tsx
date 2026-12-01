"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, PackageSearch, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { esMotivoAjusteValido, motivosAjustePorSigno, type AjusteEspecialInput, type MotivoAjusteEspecial } from "@/modules/inventario/inventario.schema";
import { textoCostoPromedio } from "@/modules/inventario/costos";
import { cn, formatNumber, formatSoles } from "@/shared/utils";
import {
  Field,
  FormSection,
  Input,
  Select,
  Textarea,
} from "@/shared/ui/field";
import { Button, LinkButton } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Alert } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { StatusPill } from "@/shared/ui/status-pill";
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
  proveedores_count: number;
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
 * Mensaje de dominio que devuelven Zod y la RPC. En pantalla se sustituye
 * por una versión corta: el contrato de la API no cambia.
 */
const MENSAJE_MOTIVO_API =
  "Debe seleccionar un motivo de ajuste válido para cada producto afectado";

/**
 * UT-35 · Formulario de ajuste especial multiproducto.
 *
 * Flujo:
 *  1. El supervisor busca un producto en `ProductoAutocomplete` y lo
 *     selecciona. Se inserta una fila con stock teórico y costo unitario
 *     promedio de todos sus proveedores (CA 1).
 *  2. Ingresa el conteo físico. La diferencia (±) y el impacto se calculan
 *     en vivo (CA 2 y CA 5).
 *  3. El motivo se ofrece según el signo de la diferencia (sobrante /
 *     faltante). Sin motivo válido y con diferencia ≠ 0 se bloquea la
 *     confirmación (CA 4).
 *  4. Las filas con diferencia = 0 se muestran como "Sin variación" y se
 *     omiten del payload (CA 6).
 *  5. "Aplicar ajuste general" abre el modal de confirmación con el
 *     desglose (CA 7). Cancelar preserva el formulario (CA 8). Confirmar
 *     dispara POST /api/ajustes (CA 9).
 *
 * Errores de fila (motivo y stock físico): no se dibujan párrafos inline.
 * Cada control reserva un slot fijo de 16px que muestra un icono de alerta
 * con tooltip y texto equivalente para lectores de pantalla, más el borde
 * rojo de `aria-invalid`. Así la altura de las filas nunca salta. El estado
 * de error se revela tras el primer intento de confirmar o cuando el
 * usuario abandona el control, y el aviso agregado va en un único toast
 * que enfoca la primera fila pendiente.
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
  const [intentoConfirmar, setIntentoConfirmar] = useState(false);
  const [tocados, setTocados] = useState<Set<string>>(new Set());

  const motivoRefs = useRef(new Map<number, HTMLSelectElement>());
  const stockRefs = useRef(new Map<number, HTMLInputElement>());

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
      if (!esMotivoAjusteValido(r.motivo, d)) {
        errs.motivo =
          d !== null && d > 0
            ? "Elige un motivo de sobrante para esta fila"
            : "Elige un motivo de faltante para esta fila";
      }

      if (errs.stock_fisico || errs.motivo) map.set(r.id_producto, errs);
    }
    return map;
  }, [rows]);

  const hayErrores = errores.size > 0;

  function marcarTocado(idProducto: number, campo: "motivo" | "stock") {
    setTocados((prev) => {
      const clave = `${idProducto}:${campo}`;
      if (prev.has(clave)) return prev;
      const next = new Set(prev);
      next.add(clave);
      return next;
    });
  }

  /** El error de un control se muestra tras intentar confirmar o al salir de él. */
  function revelado(idProducto: number, campo: "motivo" | "stock") {
    return intentoConfirmar || tocados.has(`${idProducto}:${campo}`);
  }

  function agregar(producto: ProductoAjuste) {
    setRows((prev) => [
      ...prev,
      {
        id_producto: producto.id_producto,
        nombre: producto.nombre,
        capacidad: producto.capacidad,
        stock_teorico: producto.stock_teorico,
        costo_unitario: producto.costo_unitario,
        proveedores_count: producto.proveedores_count,
        stock_fisico: "",
        motivo: "",
      },
    ]);
  }

  function quitar(idProducto: number) {
    setRows((prev) => prev.filter((r) => r.id_producto !== idProducto));
    motivoRefs.current.delete(idProducto);
    stockRefs.current.delete(idProducto);
    setTocados((prev) => {
      const next = new Set(prev);
      next.delete(`${idProducto}:motivo`);
      next.delete(`${idProducto}:stock`);
      return next;
    });
  }

  function actualizar(idProducto: number, patch: Partial<Row>) {
    // Al editar el conteo, el motivo vuelve a estar "sin revisar": si el
    // signo cambia se limpia la elección y no se marca en rojo de inmediato.
    if (patch.stock_fisico !== undefined) {
      setTocados((prev) => {
        const clave = `${idProducto}:motivo`;
        if (!prev.has(clave)) return prev;
        const next = new Set(prev);
        next.delete(clave);
        return next;
      });
    }

    setRows((prev) =>
      prev.map((r) => {
        if (r.id_producto !== idProducto) return r;
        const next = { ...r, ...patch };
        // Si cambia el signo de la diferencia (o pasa a 0 / sin conteo),
        // el motivo elegido deja de aplicar y se limpia.
        if (patch.stock_fisico !== undefined) {
          const signo = (x: number | null) =>
            x === null ? null : x === 0 ? 0 : x > 0 ? 1 : -1;
          if (signo(diferencia(r)) !== signo(diferencia(next))) {
            next.motivo = "";
          }
        }
        return next;
      }),
    );
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIntentoConfirmar(true);

    if (filasProcesables.length === 0) {
      toast.warning("Agrega al menos un producto con diferencia para aplicar", {
        id: "ajuste-errores",
      });
      return;
    }

    if (filasSinConteo.length > 0) {
      toast.warning(
        "Completa el conteo físico de todos los productos o quita las filas que no apliquen",
        { id: "ajuste-errores" },
      );
      return;
    }

    if (hayErrores) {
      const conMotivo = rows.find((r) => errores.get(r.id_producto)?.motivo);
      if (conMotivo) {
        toast.warning("Selecciona el motivo en las filas marcadas", {
          id: "ajuste-errores",
        });
        motivoRefs.current.get(conMotivo.id_producto)?.focus();
        return;
      }

      const conStock = rows.find((r) => errores.get(r.id_producto)?.stock_fisico);
      toast.warning("Revisa el stock físico de las filas marcadas", {
        id: "ajuste-errores",
      });
      if (conStock) stockRefs.current.get(conStock.id_producto)?.focus();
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
        const mensaje =
          typeof json.error === "string"
            ? json.error
            : `Error ${res.status} al aplicar el ajuste`;
        toast.error(
          mensaje === MENSAJE_MOTIVO_API ? "Selecciona un motivo válido" : mensaje,
        );
        setEnviando(false);
        return;
      }

      toast.success(json.mensaje ?? "Ajuste especial aplicado");
      setConfirmando(false);
      setRows([]);
      setObservacion("");
      setIntentoConfirmar(false);
      setTocados(new Set());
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
    proveedores_count: r.proveedores_count,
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
                  <th
                    className="px-4 py-3 text-right font-medium"
                    title="Promedio de los precios de compra de todos los proveedores del producto"
                  >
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
                  const catalogo = motivosAjustePorSigno(d);
                  const errMotivo = revelado(r.id_producto, "motivo")
                    ? err?.motivo
                    : undefined;
                  const errStock = revelado(r.id_producto, "stock")
                    ? err?.stock_fisico
                    : undefined;

                  return (
                    <tr
                      key={r.id_producto}
                      className={cn(sinVariacion && "bg-slate-50/60 text-muted")}
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{r.nombre}</p>
                        <p className="text-xs text-muted">{r.capacidad}</p>
                      </td>

                      <td className="px-4 py-3 text-right font-mono">
                        {formatNumber(r.stock_teorico)}
                      </td>

                      <td className="px-4 py-3 text-right font-mono">
                        {r.costo_unitario === null ? (
                          <span
                            className="text-muted"
                            title="El producto no tiene proveedores asociados"
                          >
                            Sin costo
                          </span>
                        ) : (
                          <span title={textoCostoPromedio(r.proveedores_count)}>
                            {formatSoles(r.costo_unitario)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Input
                            ref={(el) => {
                              if (el) stockRefs.current.set(r.id_producto, el);
                              else stockRefs.current.delete(r.id_producto);
                            }}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            className="w-24 text-right font-mono"
                            value={r.stock_fisico}
                            disabled={enviando}
                            aria-invalid={!!errStock}
                            aria-describedby={
                              errStock ? `stock-aviso-${r.id_producto}` : undefined
                            }
                            onBlur={() => marcarTocado(r.id_producto, "stock")}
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
                          <AvisoCampo
                            id={`stock-aviso-${r.id_producto}`}
                            mensaje={errStock}
                          />
                        </div>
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
                        <div className="flex items-center gap-1.5">
                          <Select
                            ref={(el) => {
                              if (el) motivoRefs.current.set(r.id_producto, el);
                              else motivoRefs.current.delete(r.id_producto);
                            }}
                            className="w-52"
                            value={r.motivo}
                            disabled={enviando || sinVariacion || d === null}
                            aria-invalid={!!errMotivo}
                            aria-describedby={
                              errMotivo ? `motivo-aviso-${r.id_producto}` : undefined
                            }
                            onBlur={() => marcarTocado(r.id_producto, "motivo")}
                            onChange={(e) =>
                              actualizar(r.id_producto, {
                                motivo: e.target.value as MotivoAjusteEspecial | "",
                              })
                            }
                          >
                            <option value="">
                              {sinVariacion
                                ? "No aplica"
                                : d === null
                                  ? "Completa el conteo…"
                                  : d > 0
                                    ? "Motivo de sobrante…"
                                    : "Motivo de faltante…"}
                            </option>
                            {(catalogo ?? []).map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </Select>
                          <AvisoCampo
                            id={`motivo-aviso-${r.id_producto}`}
                            mensaje={errMotivo}
                          />
                        </div>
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
            <Button type="submit" disabled={enviando || sinFilasProcesables}>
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

/**
 * Slot de aviso de un control de la grilla.
 *
 * Ocupa siempre 16px, haya error o no: así la fila no cambia de alto ni de
 * ancho cuando el aviso aparece. El detalle del problema va en el tooltip
 * (`title` sobre un `<span>`, que es fiable en todos los navegadores) y en
 * un texto `sr-only` enlazado con `aria-describedby`. Nunca se dibuja un
 * párrafo inline.
 */
function AvisoCampo({ id, mensaje }: { id: string; mensaje?: string }) {
  return (
    <span
      className="grid size-4 shrink-0 place-items-center text-danger"
      title={mensaje}
    >
      {mensaje ? (
        <>
          <CircleAlert className="size-4" aria-hidden />
          <span id={id} className="sr-only">
            {mensaje}
          </span>
        </>
      ) : null}
    </span>
  );
}