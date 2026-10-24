"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Categoria, Proveedor } from "@/lib/types";
import { entradaSchema, type EntradaInput } from "@/lib/entrada-validation";
import { productoEntradaSchema } from "@/lib/validations";
import { Field, FormSection, Input, Select, Textarea } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import type { ProductoOpcion } from "@/components/inventario/producto-select";

function hoyLocal() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

const VACIO: EntradaInput = {
  id_proveedor: 0,
  tipo_documento: "factura",
  serie: "",
  numero: "",
  fecha_documento: hoyLocal(),
  igv: 0,
  observacion: "",
  items: [{ id_producto: 0, cantidad: 1, precio_compra: 0 }],
};

type NuevoProducto = {
  id_categoria: number;
  nombre: string;
  marca: string;
  capacidad: string;
  anada: number;
};

type CompraInicial = {
  idProducto: number;
  idProveedor?: number;
  cantidad?: number;
  precioCompra?: number;
};

const NUEVO_PRODUCTO_VACIO: NuevoProducto = {
  id_categoria: 0,
  nombre: "",
  marca: "",
  capacidad: "",
  anada: new Date().getFullYear(),
};

export function EntradaForm({
  categorias,
  proveedores,
  productos,
  usuario,
  compraInicial,
}: {
  categorias: Categoria[];
  proveedores: Proveedor[];
  productos: ProductoOpcion[];
  usuario: string;
  compraInicial?: CompraInicial;
}) {
  const router = useRouter();
  const [productosDisponibles, setProductosDisponibles] = useState(productos);
  const [creandoProductoIndex, setCreandoProductoIndex] = useState<number | null>(null);
  const [nuevoProducto, setNuevoProducto] = useState<NuevoProducto>(NUEVO_PRODUCTO_VACIO);
  const [guardandoProducto, setGuardandoProducto] = useState(false);
  const [compraPendiente, setCompraPendiente] = useState<EntradaInput | null>(null);
  const [registrandoCompra, setRegistrandoCompra] = useState(false);
  const productoCreadoPendiente = useRef<{ index: number; id: number } | null>(null);
  const valoresIniciales = useMemo<EntradaInput>(() => ({
    ...VACIO,
    id_proveedor: compraInicial?.idProveedor ?? VACIO.id_proveedor,
    items: [{
      id_producto: compraInicial?.idProducto ?? 0,
      cantidad: compraInicial?.cantidad ?? 1,
      precio_compra: compraInicial?.precioCompra ?? 0,
    }],
  }), [compraInicial]);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EntradaInput>({ resolver: zodResolver(entradaSchema), defaultValues: valoresIniciales, mode: "onTouched" });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = useWatch({ control, name: "items" });
  const idProveedor = useWatch({ control, name: "id_proveedor" });
  const serie = useWatch({ control, name: "serie" });
  const proveedorSeleccionado = useMemo(
    () => proveedores.find((p) => p.id_proveedor === Number(idProveedor)),
    [proveedores, idProveedor],
  );

  // El option debe existir en el select antes de aplicar el valor de RHF.
  // Esto evita que el navegador conserve "Selecciona un producto…" al crear
  // un artículo nuevo desde la misma línea de compra.
  useEffect(() => {
    const pendiente = productoCreadoPendiente.current;
    if (!pendiente) return;
    const existe = productosDisponibles.some((p) => p.id_producto === pendiente.id);
    if (!existe) return;

    setValue(`items.${pendiente.index}.id_producto`, pendiente.id, {
      shouldDirty: true,
      shouldValidate: true,
    });
    productoCreadoPendiente.current = null;
  }, [productosDisponibles, setValue]);

  const subtotal = useMemo(
    () => (items ?? []).reduce((sum, item) => sum + (Number(item.cantidad) || 0) * (Number(item.precio_compra) || 0), 0),
    [items],
  );
  // El IGV no se solicita en esta etapa y se registra internamente como cero.
  const total = subtotal;
  const dinero = (n: number) => `S/ ${n.toFixed(2)}`;

  function abrirNuevoProducto(index: number) {
    setNuevoProducto(NUEVO_PRODUCTO_VACIO);
    setCreandoProductoIndex(index);
  }

  async function crearProductoDesdeCompra(index: number) {
    const validado = productoEntradaSchema.safeParse({
      ...nuevoProducto,
      id_categoria: Number(nuevoProducto.id_categoria),
      anada: Number(nuevoProducto.anada),
      stock_actual: 0,
      stock_minimo: 0,
      precio_venta: 0,
      estado: "activo",
      proveedores: [],
    });
    if (!validado.success) {
      toast.error(validado.error.issues[0]?.message ?? "Completa los datos del producto");
      return;
    }

    setGuardandoProducto(true);
    try {
      const res = await fetch("/api/entradas/productos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validado.data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data?.id_producto) {
        toast.error("No se pudo crear el producto", { description: json.error ?? `Error ${res.status}` });
        return;
      }

      const productoCreado: ProductoOpcion = {
        id_producto: Number(json.data.id_producto),
        nombre: validado.data.nombre,
        capacidad: validado.data.capacidad,
        stock_actual: 0,
        precio_venta: 0,
      };
      setProductosDisponibles((actuales) => [...actuales, productoCreado]);
      productoCreadoPendiente.current = { index, id: productoCreado.id_producto };
      setCreandoProductoIndex(null);
      toast.success("Producto creado y agregado a la compra");
    } catch {
      toast.error("No se pudo conectar con el servidor");
    } finally {
      setGuardandoProducto(false);
    }
  }

  async function registrarCompra(values: EntradaInput) {
    setRegistrandoCompra(true);
    try {
      const res = await fetch("/api/entradas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, igv: 0 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("No se pudo registrar la compra", { description: json.error ?? `Error ${res.status}` });
        return;
      }
      toast.success("Compra registrada y stock actualizado");
      router.push("/entradas");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    } finally {
      setRegistrandoCompra(false);
    }
  }

  function solicitarConfirmacion(values: EntradaInput) {
    setCompraPendiente(values);
  }

  const totalConfirmacion = compraPendiente?.items.reduce(
    (sum, item) => sum + Number(item.cantidad) * Number(item.precio_compra),
    0,
  ) ?? 0;

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(solicitarConfirmacion)} noValidate className="space-y-8">
        <FormSection title="Documento de compra">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field label="Proveedor" htmlFor="id_proveedor" required error={errors.id_proveedor?.message}>
              <Select id="id_proveedor" aria-invalid={!!errors.id_proveedor} {...register("id_proveedor", { valueAsNumber: true })}>
                <option value={0}>Selecciona un proveedor…</option>
                {proveedores.map((p) => <option key={p.id_proveedor} value={p.id_proveedor}>{p.nombre}</option>)}
              </Select>
              {proveedorSeleccionado && (
                <div className="rounded-md border border-brand/20 bg-brand/5 px-3 py-2 text-xs text-slate-700">
                  <p className="font-semibold text-navy">Datos del proveedor</p>
                  <dl className="mt-1 grid gap-x-3 gap-y-0.5 sm:grid-cols-2">
                    <div><dt className="inline text-muted">RUC: </dt><dd className="inline font-mono">{proveedorSeleccionado.ruc || "No registrado"}</dd></div>
                    <div><dt className="inline text-muted">Dirección: </dt><dd className="inline">{proveedorSeleccionado.direccion || "No registrada"}</dd></div>
                    <div><dt className="inline text-muted">Contacto: </dt><dd className="inline">{proveedorSeleccionado.contacto || "No registrado"}</dd></div>
                    <div><dt className="inline text-muted">Teléfono: </dt><dd className="inline">{proveedorSeleccionado.telefono || "No registrado"}</dd></div>
                    <div><dt className="inline text-muted">Correo: </dt><dd className="inline break-all">{proveedorSeleccionado.email || "No registrado"}</dd></div>
                    <div><dt className="inline text-muted">Estado: </dt><dd className="inline capitalize">{proveedorSeleccionado.estado}</dd></div>
                  </dl>
                </div>
              )}
            </Field>
            <Field label="Tipo de documento" htmlFor="tipo_documento" required error={errors.tipo_documento?.message}>
              <Select id="tipo_documento" {...register("tipo_documento")}>
                <option value="factura">Factura</option>
                <option value="boleta">Boleta</option>
                <option value="guia">Guía de remisión</option>
                <option value="otro">Otro</option>
              </Select>
            </Field>
            <Field label="Serie" htmlFor="serie" error={errors.serie?.message} hint="Ejemplo: F001. El correlativo se reinicia cada día.">
              <Input id="serie" placeholder="F001" {...register("serie")} />
            </Field>
            <Field label="Número" htmlFor="numero" hint="Se genera automáticamente desde 00000001 para cada fecha y serie.">
              <output
                id="numero"
                aria-live="polite"
                className="pointer-events-none flex h-9 select-none items-center rounded-[6px] border border-border bg-slate-100 px-3 text-sm text-slate-500"
              >
                {serie?.trim() ? "Automático al registrar" : "Sin numeración"}
              </output>
            </Field>
          </div>
          <div className="grid gap-4">
            <Field label="Fecha del documento" htmlFor="fecha_documento" required error={errors.fecha_documento?.message}>
              <Input id="fecha_documento" type="date" value={VACIO.fecha_documento} disabled className="font-mono" />
              <input id="fecha-documento-valor" type="hidden" {...register("fecha_documento")} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Productos recibidos">
          <div className="space-y-4">
            {fields.map((field, index) => {
              const error = errors.items?.[index];
              const producto = productosDisponibles.find((p) => p.id_producto === Number(items?.[index]?.id_producto));
              const cantidad = Number(items?.[index]?.cantidad) || 0;
              const precio = Number(items?.[index]?.precio_compra) || 0;
              return (
                <div key={field.id} className="grid items-start gap-3 rounded-lg border border-border p-4 md:grid-cols-[minmax(0,2fr)_110px_150px_120px_auto]">
                  <Field label={index === 0 ? "Producto" : `Producto ${index + 1}`} htmlFor={`items.${index}.id_producto`} required error={error?.id_producto?.message} hint={producto ? `Stock actual: ${producto.stock_actual}` : undefined}>
                    <div className="flex items-start gap-2">
                      <Select id={`items.${index}.id_producto`} className="min-w-0 flex-1" aria-invalid={!!error?.id_producto} {...register(`items.${index}.id_producto`, { valueAsNumber: true })}>
                      <option value={0}>Selecciona un producto…</option>
                        {productosDisponibles.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.nombre} · {p.capacidad}</option>)}
                      </Select>
                      <Button variant="secondary" className="shrink-0 px-3" onClick={() => abrirNuevoProducto(index)} aria-label="Crear producto nuevo">
                        <Plus className="size-4" /> <span className="hidden xl:inline">Nuevo</span>
                      </Button>
                    </div>
                    {creandoProductoIndex === index && (
                      <div className="mt-2 space-y-3 rounded-md border border-brand/20 bg-brand/5 p-3">
                        <p className="text-xs font-semibold text-navy">Agregar producto al catálogo</p>
                        <p className="text-xs text-muted">El proveedor y el costo se vincularán al confirmar la compra.</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Categoría" htmlFor={`nuevo-categoria-${index}`} required>
                            <Select id={`nuevo-categoria-${index}`} value={nuevoProducto.id_categoria} onChange={(e) => setNuevoProducto((actual) => ({ ...actual, id_categoria: Number(e.target.value) }))}>
                              <option value={0}>Selecciona una categoría…</option>
                              {categorias.filter((c) => c.estado === "activo").map((c) => <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>)}
                            </Select>
                          </Field>
                          <Field label="Nombre" htmlFor={`nuevo-nombre-${index}`} required>
                            <Input id={`nuevo-nombre-${index}`} value={nuevoProducto.nombre} onChange={(e) => setNuevoProducto((actual) => ({ ...actual, nombre: e.target.value }))} placeholder="Ej: Cabernet Reserva" />
                          </Field>
                          <Field label="Marca" htmlFor={`nuevo-marca-${index}`} required>
                            <Input id={`nuevo-marca-${index}`} value={nuevoProducto.marca} onChange={(e) => setNuevoProducto((actual) => ({ ...actual, marca: e.target.value }))} placeholder="Ej: Viña Santa Rita" />
                          </Field>
                          <Field label="Capacidad" htmlFor={`nuevo-capacidad-${index}`} required>
                            <Input id={`nuevo-capacidad-${index}`} value={nuevoProducto.capacidad} onChange={(e) => setNuevoProducto((actual) => ({ ...actual, capacidad: e.target.value }))} placeholder="Ej: 750 ml" />
                          </Field>
                          <Field label="Añada / Año" htmlFor={`nuevo-anada-${index}`} required>
                            <Input id={`nuevo-anada-${index}`} type="number" min={1900} max={new Date().getFullYear()} value={nuevoProducto.anada} onChange={(e) => setNuevoProducto((actual) => ({ ...actual, anada: Number(e.target.value) }))} />
                          </Field>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button variant="secondary" onClick={() => setCreandoProductoIndex(null)} disabled={guardandoProducto}>Cancelar</Button>
                          <Button onClick={() => crearProductoDesdeCompra(index)} disabled={guardandoProducto}>{guardandoProducto ? "Creando…" : "Crear y agregar"}</Button>
                        </div>
                      </div>
                    )}
                  </Field>
                  <Field label="Cantidad" htmlFor={`items.${index}.cantidad`} required error={error?.cantidad?.message}>
                    <Input id={`items.${index}.cantidad`} type="number" min={1} step={1} className="font-mono" {...register(`items.${index}.cantidad`, { valueAsNumber: true })} />
                  </Field>
                  <Field label="Precio unitario" htmlFor={`items.${index}.precio_compra`} required error={error?.precio_compra?.message}>
                    <Input id={`items.${index}.precio_compra`} type="number" min={0.01} step={0.01} className="font-mono" {...register(`items.${index}.precio_compra`, { valueAsNumber: true })} />
                  </Field>
                  <div className="pt-6 text-right font-mono text-sm font-semibold text-navy">{dinero(cantidad * precio)}</div>
                  <Button variant="secondary" className="mt-6 px-3" onClick={() => remove(index)} disabled={fields.length === 1} aria-label={`Quitar producto ${index + 1}`}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              );
            })}
          </div>
          {errors.items?.message && <p className="text-xs text-danger" role="alert">{errors.items.message}</p>}
          <Button variant="secondary" onClick={() => append({ id_producto: 0, cantidad: 1, precio_compra: 0 })}>
            <Plus className="size-4" /> Agregar producto
          </Button>
        </FormSection>

        <Field label="Observación" htmlFor="observacion" error={errors.observacion?.message}>
          <Textarea id="observacion" placeholder="Referencia de la compra, guía o recepción (opcional)" {...register("observacion")} />
        </Field>

        <div className="rounded-lg bg-slate-50 p-4 text-right">
          <p className="text-sm text-muted">Subtotal: <strong className="font-mono text-slate-800">{dinero(subtotal)}</strong></p>
          <p className="mt-1 text-lg font-bold text-navy">Total: <span className="font-mono">{dinero(total)}</span></p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-muted">Responsable: {usuario} · El stock se actualizará al confirmar.</p>
          <div className="flex gap-3">
            <LinkButton href="/entradas" variant="secondary">Cancelar</LinkButton>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Registrando…" : "Registrar compra"}</Button>
          </div>
        </div>
      </form>
      {compraPendiente && (
        <Modal
          titulo="Confirmar compra"
          onClose={() => { if (!registrandoCompra) setCompraPendiente(null); }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCompraPendiente(null)} disabled={registrandoCompra}>Volver a editar</Button>
              <Button onClick={() => { void registrarCompra(compraPendiente); }} disabled={registrandoCompra}>
                {registrandoCompra ? "Registrando…" : "Confirmar compra"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 rounded-md border border-border bg-slate-50 p-3 text-sm sm:grid-cols-2">
              <div><p className="text-xs uppercase text-muted">Proveedor</p><p className="font-medium text-navy">{proveedores.find((p) => p.id_proveedor === compraPendiente.id_proveedor)?.nombre ?? "—"}</p></div>
              <div><p className="text-xs uppercase text-muted">Documento</p><p className="font-medium capitalize text-navy">{compraPendiente.tipo_documento}</p></div>
            </div>
            <div className="overflow-hidden rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-muted">
                  <tr><th className="px-3 py-2">Producto</th><th className="px-3 py-2 text-right">Cantidad</th><th className="px-3 py-2 text-right">Total</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {compraPendiente.items.map((item) => {
                    const producto = productosDisponibles.find((p) => p.id_producto === item.id_producto);
                    return (
                      <tr key={item.id_producto}>
                        <td className="px-3 py-2 font-medium">{producto ? `${producto.nombre} · ${producto.capacidad}` : `Producto #${item.id_producto}`}</td>
                        <td className="px-3 py-2 text-right font-mono">{item.cantidad}</td>
                        <td className="px-3 py-2 text-right font-mono">{dinero(Number(item.cantidad) * Number(item.precio_compra))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-3 text-sm">
              <span className="text-muted">Total de la compra</span>
              <strong className="font-mono text-lg text-navy">{dinero(totalConfirmacion)}</strong>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
