"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ventaSchema, type VentaFormInput, type VentaInput } from "@/lib/validations";
import type { VentaConDetalle } from "@/lib/types";
import { Field, FormSection, Input, Select, Textarea } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Modal } from "@/components/ui/modal";
import { formatSoles, formatFecha } from "@/lib/utils";
import { ProductoSelect, type ProductoOpcionVenta } from "@/components/inventario/producto-select";

/**
 * Art. 8, Numeral 3.10 del Reglamento de Comprobantes de Pago:
 * la identificación del comprador es obligatoria cuando el importe total
 * de la venta SUPERA los S/ 700.00 (estrictamente mayor, no ≥).
 * Si el monto es igual o menor, el comprobante puede emitirse sin
 * identificar al comprador como "Cliente Vario".
 */
const UMBRAL_SUNAT = 700;

function filaVacia() {
  return { id_producto: 0, cantidad: 1, precio_unitario: 0, descuento_pct: 0 };
}

interface TotalesVenta {
  subtotal: number;
  igv: number;
  isc: number;
  total: number;
}

function calcularTotales(items: VentaInput["items"], productos: ProductoOpcionVenta[]): TotalesVenta {
  let subtotal = 0, igv = 0, isc = 0;
  for (const it of items) {
    const prod = productos.find((p) => p.id_producto === Number(it.id_producto));
    const base = Math.round(Number(it.precio_unitario) * Number(it.cantidad) * (1 - Number(it.descuento_pct) / 100) * 100) / 100;
    subtotal += base;
    igv += Math.round(base * 0.18 * 100) / 100;
    isc += Math.round(base * ((prod?.isc_pct ?? 0) / 100) * 100) / 100;
  }
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    igv: Math.round(igv * 100) / 100,
    isc: Math.round(isc * 100) / 100,
    total: Math.round((subtotal + igv + isc) * 100) / 100,
  };
}

interface Confirmacion {
  valores: VentaInput;
  totales: TotalesVenta;
}

export function VentaForm({
  venta,
  productos,
  readOnly = false,
}: {
  venta?: VentaConDetalle;
  productos: ProductoOpcionVenta[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const editando = venta !== undefined;

  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [enviando, setEnviando] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<VentaFormInput, unknown, VentaInput>({
    resolver: zodResolver(ventaSchema),
    mode: "onTouched",
    defaultValues: venta
      ? {
          tipo_doc_cliente: venta.tipo_doc_cliente ?? "",
          cliente_documento: venta.cliente_documento ?? "",
          cliente_nombre: venta.cliente_nombre ?? "",
          forma_pago: venta.forma_pago,
          observacion: venta.observacion ?? "",
          items: venta.items.map((i) => ({
            id_producto: i.id_producto,
            cantidad: i.cantidad,
            precio_unitario: Number(i.precio_unitario),
            descuento_pct: Number(i.descuento_pct),
          })),
        }
      : {
          tipo_doc_cliente: "",
          cliente_documento: "",
          cliente_nombre: "",
          forma_pago: "efectivo",
          observacion: "",
          items: [filaVacia()],
        },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  const tipoDoc = useWatch({ control, name: "tipo_doc_cliente" });
  const items = useWatch({ control, name: "items" });

  const totales = useMemo(
    () => calcularTotales((items ?? []) as VentaInput["items"], productos),
    [items, productos],
  );

  // Estrictamente mayor: S/ 700.00 exactos NO requieren identificación.
  const superaUmbral = totales.total > UMBRAL_SUNAT;
  const nombreObligatorio = Boolean(tipoDoc) || superaUmbral;
  const labelNombre =
    tipoDoc === "RUC" ? "Razón social"
    : tipoDoc === "DNI" ? "Apellidos y nombres completos"
    : "Nombre / Razón social";

  /**
   * Si la venta cruza el umbral mientras el tipo está en "Cliente Vario",
   * forzamos DNI para que el usuario pueda escribir un documento. Se ejecuta
   * solo cuando el campo está vacío, así no molesta si el usuario ya eligió.
   */
  useEffect(() => {
    if (superaUmbral && !tipoDoc) {
      setValue("tipo_doc_cliente", "DNI", { shouldValidate: false });
    }
  }, [superaUmbral, tipoDoc, setValue]);

  /**
   * Al cambiar a "Cliente Vario" (tipo vacío), limpiamos documento y nombre.
   * Sin esto, Zod exige "Selecciona DNI o RUC" porque detecta un documento
   * huérfano sin tipo — un error que el usuario no entiende, ya que
   * explícitamente eligió no identificar al cliente.
   *
   * Solo aplica cuando la venta NO supera el umbral: en ese caso el
   * select ya tiene la opción "Cliente Vario" deshabilitada.
   */
  function onTipoDocChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const nuevo = e.target.value;
    if (nuevo === "") {
      setValue("cliente_documento", "", { shouldValidate: false });
      setValue("cliente_nombre", "", { shouldValidate: false });
      clearErrors(["cliente_documento", "cliente_nombre", "tipo_doc_cliente"]);
    }
  }

  /** Paso 1: al enviar, se validan reglas SUNAT dependientes del total y se abre el modal. */
  function onSubmit(values: VentaInput) {
    const total = calcularTotales(values.items, productos).total;
    clearErrors(["cliente_documento", "cliente_nombre", "tipo_doc_cliente"]);

    let ok = true;
    if (total > UMBRAL_SUNAT) {
      if (!values.tipo_doc_cliente) {
        setError("tipo_doc_cliente", { type: "manual", message: "Obligatorio en ventas que superan S/ 700" });
        ok = false;
      }
      if (!values.cliente_documento) {
        setError("cliente_documento", { type: "manual", message: "Obligatorio en ventas que superan S/ 700" });
        ok = false;
      }
      if (!values.cliente_nombre) {
        setError("cliente_nombre", { type: "manual", message: "Obligatorio en ventas que superan S/ 700" });
        ok = false;
      }
    }
    if (!ok) return;

    setConfirmacion({ valores: values, totales: calcularTotales(values.items, productos) });
  }

  async function confirmarEnvio() {
    if (!confirmacion) return;
    setEnviando(true);
    try {
      const url = editando ? `/api/ventas/${venta!.id_venta}` : "/api/ventas";
      const method = editando ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(confirmacion.valores),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error ?? `Error ${res.status} al guardar la venta`);
        setEnviando(false);
        return;
      }
      toast.success(json.mensaje ?? (editando ? "Venta actualizada" : "Venta registrada"));
      setConfirmacion(null);
      router.push("/ventas");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
      setEnviando(false);
    }
  }

  const num = { valueAsNumber: true } as const;

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-8">
        {readOnly && (
          <Alert tone="danger" title="Venta anulada">
            {venta?.motivo_anulacion ?? "Esta venta fue anulada."} Los movimientos fueron revertidos.
          </Alert>
        )}

        <FormSection title="Cliente y pago">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Tipo de documento" htmlFor="tipo_doc_cliente" error={errors.tipo_doc_cliente?.message}>
              <Select
                id="tipo_doc_cliente"
                disabled={readOnly}
                {...register("tipo_doc_cliente", { onChange: onTipoDocChange })}
              >
                <option value="" disabled={superaUmbral}>
                  Cliente Vario
                </option>
                <option value="DNI">DNI</option>
                <option value="RUC">RUC</option>
              </Select>
            </Field>
            <Field
              label="Documento del cliente"
              htmlFor="cliente_documento"
              required={superaUmbral}
              error={errors.cliente_documento?.message}
              hint={
                tipoDoc === "DNI" ? "8 dígitos"
                : tipoDoc === "RUC" ? "11 dígitos"
                : superaUmbral ? "Obligatorio: el total supera S/ 700"
                : "Opcional si no identificas al cliente"
              }
            >
              <Input
                id="cliente_documento"
                disabled={readOnly || !tipoDoc}
                maxLength={tipoDoc === "RUC" ? 11 : 8}
                aria-invalid={!!errors.cliente_documento}
                {...register("cliente_documento")}
              />
            </Field>
            <Field label="Forma de pago" htmlFor="forma_pago" required error={errors.forma_pago?.message}>
              <Select id="forma_pago" disabled={readOnly} {...register("forma_pago")}>
                <option value="efectivo">Efectivo</option>
                <option value="tarjeta">Tarjeta</option>
                <option value="yape_plin">Yape / Plin</option>
                <option value="transferencia">Transferencia</option>
              </Select>
            </Field>
          </div>

          <Field
            label={labelNombre}
            htmlFor="cliente_nombre"
            required={nombreObligatorio}
            error={errors.cliente_nombre?.message}
            hint={
              !nombreObligatorio
                ? "Opcional. Se registra si identificas al cliente."
                : tipoDoc === "RUC"
                  ? "Obligatorio: SUNAT exige la razón social cuando se consigna RUC."
                  : superaUmbral && !tipoDoc
                    ? "Obligatorio: el total supera S/ 700."
                    : "Obligatorio: SUNAT exige apellidos y nombres completos cuando se consigna documento."
            }
          >
            <Input
              id="cliente_nombre"
              disabled={readOnly}
              maxLength={200}
              autoComplete="off"
              aria-invalid={!!errors.cliente_nombre}
              {...register("cliente_nombre")}
            />
          </Field>

          {/* Aviso permanente mientras la venta supere el umbral.
              El mensaje cita el total exacto para que se entienda que el
              umbral aplica sobre el total (base + IGV + ISC), no sobre el
              precio sin IGV que se escribe en cada línea. */}
          {superaUmbral && (
            <Alert tone="warning" title={`El total de ${formatSoles(totales.total)} supera el umbral de S/ 700`}>
              SUNAT exige identificar al cliente:{" "}
              <strong>apellidos y nombres completos + tipo y número de documento</strong>{" "}
              (Art. 8, Numeral 3.10 del Reglamento de Comprobantes de Pago).
            </Alert>
          )}
        </FormSection>

        <FormSection title="Productos">
          {fields.length === 0 && <p className="text-sm text-muted">Sin líneas.</p>}
          {fields.map((f, i) => {
            const err = errors.items?.[i];
            const prod = productos.find((p) => p.id_producto === Number(f.id_producto));
            return (
              <div key={f.id} className="grid items-start gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <Field label="Producto" htmlFor={`prod-${i}`} required error={err?.id_producto?.message}>
                  <ProductoSelect
                    id={`prod-${i}`}
                    productos={productos}
                    disabled={readOnly}
                    aria-invalid={!!err?.id_producto}
                    {...register(`items.${i}.id_producto`, num)}
                  />
                </Field>
                <Field label="Cantidad" htmlFor={`cant-${i}`} required error={err?.cantidad?.message}>
                  <Input
                    id={`cant-${i}`}
                    type="number"
                    min={1}
                    step={1}
                    disabled={readOnly}
                    className="font-mono"
                    {...register(`items.${i}.cantidad`, num)}
                  />
                </Field>
                <Field
                  label="Precio S/"
                  htmlFor={`precio-${i}`}
                  required
                  error={err?.precio_unitario?.message}
                  hint={prod ? `Sugerido: ${formatSoles(prod.precio_venta)}` : undefined}
                >
                  <Input
                    id={`precio-${i}`}
                    type="number"
                    min={0}
                    step={0.01}
                    disabled={readOnly}
                    className="font-mono"
                    {...register(`items.${i}.precio_unitario`, num)}
                  />
                </Field>
                <Field label="Desc. %" htmlFor={`desc-${i}`} error={err?.descuento_pct?.message}>
                  <Input
                    id={`desc-${i}`}
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    disabled={readOnly}
                    className="font-mono"
                    {...register(`items.${i}.descuento_pct`, num)}
                  />
                </Field>
                {!readOnly && (
                  <Button
                    variant="secondary"
                    className="mt-6 px-3"
                    onClick={() => remove(i)}
                    aria-label={`Quitar línea ${i + 1}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            );
          })}
          {!readOnly && (
            <Button variant="secondary" onClick={() => append(filaVacia())}>
              <Plus className="size-4" /> Agregar línea
            </Button>
          )}

          {/* Total en vivo: una línea discreta para que el cajero sepa cuándo
              cruza el umbral. El desglose completo vive en el modal de
              confirmación. */}
          <div className="flex items-center justify-end gap-3 border-t border-border pt-3">
            <span className="text-[13px] text-muted">Total de la venta</span>
            <span className="font-mono text-base font-semibold text-navy">
              {formatSoles(totales.total)}
            </span>
          </div>
        </FormSection>

        <FormSection title="Observaciones">
          <Field label="Observación (opcional)" htmlFor="observacion">
            <Textarea id="observacion" disabled={readOnly} maxLength={255} {...register("observacion")} />
          </Field>
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          <LinkButton href="/ventas" variant="secondary">Volver</LinkButton>
          {!readOnly && (
            <Button type="submit" disabled={isSubmitting || enviando}>
              {editando ? "Guardar cambios" : "Registrar venta"}
            </Button>
          )}
        </div>
      </form>

      {confirmacion && (
        <ModalConfirmacion
          editando={editando}
          valores={confirmacion.valores}
          totales={confirmacion.totales}
          productos={productos}
          enviando={enviando}
          onCancelar={() => setConfirmacion(null)}
          onConfirmar={confirmarEnvio}
        />
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

function ModalConfirmacion({
  editando,
  valores,
  totales,
  productos,
  enviando,
  onCancelar,
  onConfirmar,
}: {
  editando: boolean;
  valores: VentaInput;
  totales: TotalesVenta;
  productos: ProductoOpcionVenta[];
  enviando: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const clienteLinea = valores.cliente_nombre
    ? `${valores.cliente_nombre}${valores.cliente_documento ? ` · ${valores.tipo_doc_cliente} ${valores.cliente_documento}` : ""}`
    : valores.cliente_documento
      ? `${valores.tipo_doc_cliente} ${valores.cliente_documento}`
      : "Cliente Vario";

  const formaPagoTxt = valores.forma_pago.replace("_", " / ");

  return (
    <Modal
      titulo={editando ? "Confirmar cambios de la venta" : "Confirmar venta"}
      maxAncho="max-w-2xl"
      onClose={() => { if (!enviando) onCancelar(); }}
      footer={
        <>
          <Button variant="secondary" onClick={onCancelar} disabled={enviando}>
            Volver a editar
          </Button>
          <Button onClick={onConfirmar} disabled={enviando}>
            {enviando ? "Guardando…" : editando ? "Confirmar cambios" : "Confirmar venta"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Dato label="Cliente" valor={clienteLinea} />
          <Dato label="Forma de pago" valor={formaPagoTxt} />
          <Dato label="Fecha" valor={formatFecha(new Date().toISOString())} />
        </div>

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
              {valores.items.map((it, i) => {
                const prod = productos.find((p) => p.id_producto === Number(it.id_producto));
                const base = Math.round(Number(it.precio_unitario) * Number(it.cantidad) * (1 - Number(it.descuento_pct) / 100) * 100) / 100;
                return (
                  <tr key={i}>
                    <td className="px-4 py-2 font-medium text-slate-900">
                      {prod?.nombre ?? "—"}
                      {prod?.capacidad ? <span className="text-muted"> · {prod.capacidad}</span> : null}
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{it.cantidad}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(it.precio_unitario)}</td>
                    <td className="px-4 py-2 text-right font-mono">{it.descuento_pct ? `${it.descuento_pct}%` : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(base)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="rounded-md border border-border bg-slate-50 p-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Dato label="Subtotal" valor={formatSoles(totales.subtotal)} mono />
            <Dato label="IGV (18%)" valor={formatSoles(totales.igv)} mono />
            <Dato label="ISC" valor={formatSoles(totales.isc)} mono />
            <Dato label="Total" valor={formatSoles(totales.total)} mono strong />
          </div>
          <p className="mt-3 text-xs text-muted">
            El IGV y el ISC ya están incluidos en los precios de venta. Se desglosan aquí para el registro
            tributario, aunque el comprobante se emita por un canal externo.
          </p>
        </div>

        {valores.observacion && <Dato label="Observación" valor={valores.observacion} />}
      </div>
    </Modal>
  );
}

function Dato({ label, valor, mono = false, strong = false }: { label: string; valor: string; mono?: boolean; strong?: boolean }) {
  return (
    <div>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-0.5 ${mono ? "font-mono" : ""} ${strong ? "font-semibold text-navy" : "text-slate-900"}`}>
        {valor}
      </div>
    </div>
  );
}
