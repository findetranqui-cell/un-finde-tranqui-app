"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  crearVentaSchema,
  type VentaFormInput,
  type VentaInput,
} from "@/lib/validations";
import type { VentaConDetalle } from "@/lib/types";
import { Field, FormSection, Input, Select, Textarea } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Modal } from "@/components/ui/modal";
import { cn, formatSoles, formatFecha, nivelStock } from "@/lib/utils";
import { ProductoSelect, type ProductoOpcionVenta } from "@/components/inventario/producto-select";
import { rucEsValido, type DatosRuc } from "@/lib/ruc";

/**
 * Art. 8, Numeral 3.10 del Reglamento de Comprobantes de Pago:
 * la identificación del comprador es obligatoria cuando el importe total
 * de la venta SUPERA los S/ 700.00 (estrictamente mayor, no ≥).
 */
const UMBRAL_SUNAT = 700;

function filaVacia() {
  return {
    id_producto: 0,
    cantidad: 1,
    precio_unitario: undefined as unknown as number,
    descuento_pct: 0,
  };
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
    const precio = Number(it.precio_unitario) || 0;
    const cantidad = Number(it.cantidad) || 0;
    const descuento = Number(it.descuento_pct) || 0;
    // El precio de venta del catálogo es el precio final, con impuestos incluidos.
    // Se separan los impuestos para el comprobante sin volver a sumarlos al total.
    const totalLinea = Math.round(precio * cantidad * (1 - descuento / 100) * 100) / 100;
    const tasaIsc = (prod?.isc_pct ?? 0) / 100;
    const base = Math.round((totalLinea / (1 + 0.18 + tasaIsc)) * 100) / 100;
    const iscLinea = Math.round(base * tasaIsc * 100) / 100;
    const igvLinea = Math.round((totalLinea - base - iscLinea) * 100) / 100;
    subtotal += base;
    igv += igvLinea;
    isc += iscLinea;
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
  const soloObservacion = editando && !readOnly;

  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [enviando, setEnviando] = useState(false);

  /* Resolver con la validación de stock incorporada al schema.
     Se memoiza para no recrear el resolver en cada render.
     Ver `crearVentaSchema` para el por qué de esta factory. */
  const resolver = useMemo(
    () => zodResolver(crearVentaSchema(productos, !soloObservacion)),
    [productos, soloObservacion],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<VentaFormInput, unknown, VentaInput>({
    resolver,
    /* mode: "onChange" para que el error de stock aparezca en cuanto el
       usuario escribe una cantidad inválida, sin esperar a que haga blur. */
    mode: "onChange",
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
  const itemsObservados = useWatch({ control, name: "items" });

  const totales = useMemo(
    () => calcularTotales((itemsObservados ?? []) as VentaInput["items"], productos),
    [itemsObservados, productos],
  );

  const superaUmbral = totales.total > UMBRAL_SUNAT;
  const nombreObligatorio = Boolean(tipoDoc) || superaUmbral;
  const labelNombre =
    tipoDoc === "RUC" ? "Razón social"
    : tipoDoc === "DNI" ? "Apellidos y nombres completos"
    : "Nombre / Razón social";

  useEffect(() => {
    if (superaUmbral && !tipoDoc) {
      setValue("tipo_doc_cliente", "DNI", { shouldValidate: false });
    }
  }, [superaUmbral, tipoDoc, setValue]);

  // --- Autocompletado del cliente por DNI (RENIEC) o RUC (SUNAT) ---
  const [consultandoDoc, setConsultandoDoc] = useState(false);
  const [nombreBloqueado, setNombreBloqueado] = useState(false);
  const [avisoDoc, setAvisoDoc] = useState<string | null>(null);
  const ultimoDoc = useRef<string>("");

  function liberarNombre(limpiar: boolean) {
    setNombreBloqueado(false);
    setAvisoDoc(null);
    ultimoDoc.current = "";
    if (limpiar) setValue("cliente_nombre", "", { shouldValidate: false });
  }

  async function buscarDocumento(tipo: string, numero: string) {
    const clave = `${tipo}:${numero}`;
    if (clave === ultimoDoc.current) return; // no repetir la misma consulta
    ultimoDoc.current = clave;
    setAvisoDoc(null);
    if (nombreBloqueado) {
      // venía de otro documento: se limpia hasta tener la nueva respuesta
      setNombreBloqueado(false);
      setValue("cliente_nombre", "", { shouldValidate: false });
    }

    if (tipo === "RUC" && !rucEsValido(numero)) {
      setError("cliente_documento", { type: "manual", message: "RUC inválido: revisa los dígitos" });
      return;
    }

    setConsultandoDoc(true);
    try {
      const url = tipo === "RUC" ? `/api/ruc?numero=${numero}` : `/api/dni?numero=${numero}`;
      const res = await fetch(url);
      const json = await res.json().catch(() => ({}));
      if (ultimoDoc.current !== clave) return; // el usuario ya cambió el documento
      if (!res.ok) {
        setNombreBloqueado(false);
        toast.warning(json.error ?? "No se encontraron datos para ese documento");
        return;
      }
      setValue("cliente_nombre", json.nombre, { shouldValidate: true, shouldDirty: true });
      setNombreBloqueado(true);
      toast.success(tipo === "RUC" ? "Datos completados desde SUNAT" : "Datos completados desde RENIEC");

      if (tipo === "RUC") {
        const datos = json as DatosRuc;
        if (datos.estado !== "ACTIVO" || datos.condicion !== "HABIDO") {
          setAvisoDoc(`Atención: en SUNAT figura ${datos.estado || "sin estado"} / ${datos.condicion || "sin condición"}`);
        }
      }
    } catch {
      setNombreBloqueado(false);
      toast.warning("No se pudo consultar el documento. Completa el nombre a mano.");
    } finally {
      setConsultandoDoc(false);
    }
  }

  function onDocumentoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const soloDigitos = e.target.value.replace(/\D/g, "");
    if (soloDigitos !== e.target.value) setValue("cliente_documento", soloDigitos);
    const largo = tipoDoc === "RUC" ? 11 : tipoDoc === "DNI" ? 8 : 0;
    if (largo && soloDigitos.length === largo) {
      void buscarDocumento(tipoDoc as string, soloDigitos);
    } else if (ultimoDoc.current) {
      // cambió el documento: el nombre anterior ya no corresponde
      liberarNombre(nombreBloqueado);
    }
  }

  function onTipoDocChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const nuevo = e.target.value;
    if (nombreBloqueado || ultimoDoc.current) {
      liberarNombre(true);
      setValue("cliente_documento", "", { shouldValidate: false });
    }
    if (nuevo === "") {
      setValue("cliente_documento", "", { shouldValidate: false });
      setValue("cliente_nombre", "", { shouldValidate: false });
      clearErrors(["cliente_documento", "cliente_nombre", "tipo_doc_cliente"]);
    }
  }

  /**
   * Autocompleta el precio y revalida la cantidad cuando se cambia de
   * producto. La cantidad puede ser válida para el producto anterior y no
   * serlo para el nuevo (stock distinto). Forzamos la revalidación para
   * que el error aparezca al instante.
   */
  function onProductoChange(i: number, idProducto: number) {
    const prod = productos.find((p) => p.id_producto === idProducto);
    if (!prod) return;
    setValue(`items.${i}.precio_unitario`, prod.precio_venta, {
      shouldValidate: true,
      shouldDirty: true,
    });
    void trigger(`items.${i}.cantidad`);
  }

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
                disabled={readOnly || soloObservacion}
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
                consultandoDoc ? (tipoDoc === "RUC" ? "Consultando SUNAT…" : "Consultando RENIEC…")
                : avisoDoc ? avisoDoc
                : tipoDoc === "DNI" ? "8 dígitos; completa el nombre solo"
                : tipoDoc === "RUC" ? "11 dígitos; completa la razón social sola"
                : superaUmbral ? "Obligatorio: el total supera S/ 700"
                : "Opcional si no identificas al cliente"
              }
            >
              <Input
                id="cliente_documento"
                disabled={readOnly || soloObservacion || !tipoDoc}
                maxLength={tipoDoc === "RUC" ? 11 : 8}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={!!errors.cliente_documento}
                {...register("cliente_documento", { onChange: onDocumentoChange })}
              />
            </Field>
            <Field label="Forma de pago" htmlFor="forma_pago" required error={errors.forma_pago?.message}>
              <Select id="forma_pago" disabled={readOnly || soloObservacion} {...register("forma_pago")}>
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
              nombreBloqueado
                ? tipoDoc === "RUC"
                  ? "Dato de SUNAT; cambia el RUC para modificarlo"
                  : "Dato de RENIEC; cambia el DNI para modificarlo"
                : !nombreObligatorio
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
              disabled={readOnly || soloObservacion}
              readOnly={nombreBloqueado}
              aria-readonly={nombreBloqueado}
              maxLength={200}
              autoComplete="off"
              aria-invalid={!!errors.cliente_nombre}
              {...register("cliente_nombre")}
            />
          </Field>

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
            const itemActual = (itemsObservados ?? [])[i];
            const idProducto = Number(itemActual?.id_producto ?? 0);
            const prod = productos.find((p) => p.id_producto === idProducto);
            const nivel = prod ? nivelStock(prod.stock_actual, prod.stock_minimo ?? 0) : "ok";
            return (
              <div key={f.id} className="grid items-start gap-3 md:grid-cols-[2fr_5rem_1fr_1fr_1fr_auto]">
                <Field label="Producto" htmlFor={`prod-${i}`} required error={err?.id_producto?.message}>
                  <ProductoSelect
                    id={`prod-${i}`}
                    productos={productos}
                    soloConStock
                    incluirSinStock={soloObservacion ? [idProducto] : undefined}
                    mostrarStock={false}
                    disabled={readOnly || soloObservacion}
                    aria-invalid={!!err?.id_producto}
                    {...register(`items.${i}.id_producto`, {
                      ...num,
                      onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                        onProductoChange(i, Number(e.target.value));
                      },
                    })}
                  />
                </Field>

                <Field label="Stock" htmlFor={`stock-${i}`}>
                  <Input
                    id={`stock-${i}`}
                    readOnly
                    aria-readonly
                    tabIndex={-1}
                    className={cn(
                      "text-center font-mono",
                      nivel === "critico" && "font-semibold text-danger",
                      nivel === "bajo" && "font-semibold text-warning",
                    )}
                    value={prod ? prod.stock_actual : ""}
                    placeholder="—"
                  />
                </Field>

                <Field label="Cantidad" htmlFor={`cant-${i}`} required error={err?.cantidad?.message}>
                  <Input
                    id={`cant-${i}`}
                    type="number"
                    min={1}
                    max={prod?.stock_actual || undefined}
                    disabled={readOnly || soloObservacion}
                    className="font-mono"
                    aria-invalid={!!err?.cantidad}
                    {...register(`items.${i}.cantidad`, num)}
                  />
                </Field>

                <Field label="Precio S/" htmlFor={`precio-${i}`} error={err?.precio_unitario?.message}>
                  <Input
                    id={`precio-${i}`}
                    type="number"
                    min={0}
                    step={0.01}
                    readOnly
                    disabled={soloObservacion}
                    aria-readonly
                    tabIndex={-1}
                    className="font-mono"
                    placeholder="—"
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
                    disabled={readOnly || soloObservacion}
                    className="font-mono"
                    {...register(`items.${i}.descuento_pct`, num)}
                  />
                </Field>

                {!readOnly && !soloObservacion && (
                  <Button
                    variant="secondary"
                    className="mt-6 px-3"
                    onClick={() => remove(i)}
                    disabled={fields.length === 1}
                    aria-label={`Quitar línea ${i + 1}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            );
          })}

          {!readOnly && !soloObservacion && (
            <Button variant="secondary" onClick={() => append(filaVacia())}>
              <Plus className="size-4" /> Agregar línea
            </Button>
          )}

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
                <th className="px-4 py-2 text-right font-medium">Total línea</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {valores.items.map((it, i) => {
                const prod = productos.find((p) => p.id_producto === Number(it.id_producto));
                const totalLinea = Math.round(Number(it.precio_unitario) * Number(it.cantidad) * (1 - Number(it.descuento_pct) / 100) * 100) / 100;
                return (
                  <tr key={i}>
                    <td className="px-4 py-2 font-medium text-slate-900">
                      {prod?.nombre ?? "—"}
                      {prod?.capacidad ? <span className="text-muted"> · {prod.capacidad}</span> : null}
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{it.cantidad}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(it.precio_unitario)}</td>
                    <td className="px-4 py-2 text-right font-mono">{it.descuento_pct ? `${it.descuento_pct}%` : "—"}</td>
                    <td className="px-4 py-2 text-right font-mono">{formatSoles(totalLinea)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="rounded-md border border-border bg-slate-50 p-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Dato label="Subtotal" valor={formatSoles(totales.subtotal)} mono />
            <Dato label="IGV (18%)" valor={formatSoles(totales.igv)} mono />
            <Dato label="Total" valor={formatSoles(totales.total)} mono strong />
          </div>
          <p className="mt-3 text-xs text-muted">
            El IGV ya está incluido en los precios de venta. Se desglosa aquí para el registro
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
