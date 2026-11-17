"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Categoria, Proveedor } from "@/lib/types";
import { productoSchema, type ProductoInput } from "@/lib/validations";
import { avisarCamposPendientes, marcarErroresDelServidor } from "@/lib/notificaciones";
import { Field, FormSection, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CategoriaSelect } from "./categoria-select";
import { EliminarProductoButton } from "./eliminar-producto-button";

const VACIO: ProductoInput = {
  id_categoria: 0,
  nombre: "",
  marca: "",
  capacidad: "",
  anada: new Date().getFullYear(),
  estado: "activo",
  stock_actual: 0,
  stock_minimo: 10,
  precio_venta: 0,
  proveedores: [{ id_proveedor: 0, precio_compra: 0 }],
};

const IGV = 0.18;
const redondear = (valor: number) => Math.round(valor * 100) / 100;

/**
 * UT-27 · Decisión 4b del plan.
 *
 * Devuelve los proveedores que se ofrecen en el `<Select>` de una fila:
 *   * todos los activos,
 *   * y, si el valor actual de la fila es un proveedor inactivo, también ese
 *     proveedor. Se renderiza como `<option disabled>` con sufijo "(inactivo)"
 *     y se conserva al guardar (no se pierde la asociación existente).
 *
 * No se ofrecen otros proveedores inactivos distintos del ya asociado
 * ("prohibir añadir otros inactivos"). El backend valida igualmente el
 * estado con `estado='activo'` dentro de la RPC.
 */
function opcionesProveedor(todos: Proveedor[], idSeleccionado: number): Proveedor[] {
  const activos = todos.filter((p) => p.estado === "activo");
  const seleccionado = todos.find((p) => p.id_proveedor === idSeleccionado);
  if (seleccionado && seleccionado.estado === "inactivo") {
    return [...activos, seleccionado];
  }
  return activos;
}

/** UT-14 (registrar) y UT-16/UT-27 (modificar): mismo formulario, distinto modo. */
export function ProductoForm({
  categorias,
  proveedores,
  producto,
  idProducto,
  soloCamposBasicos = false,
  onGuardado,
  onCancel,
}: {
  categorias: Categoria[];
  proveedores: Proveedor[];
  producto?: ProductoInput;
  idProducto?: number;
  /**
   * En el modal de edición solo se permite cambiar nombre, precio y stock mínimo,
   * además de las asociaciones de proveedores (UT-27).
   */
  soloCamposBasicos?: boolean;
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const editando = idProducto !== undefined;

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductoInput>({
    resolver: zodResolver(productoSchema),
    defaultValues: producto ?? VACIO,
    mode: "onTouched", // valida en línea al salir de cada campo
  });

  const { fields, append, remove } = useFieldArray({ control, name: "proveedores" });
  const precioVenta = useWatch({ control, name: "precio_venta" });
  // El array observado se usa para conocer el proveedor seleccionado en cada
  // fila y decidir qué opciones inactivas mostrar (decisión 4b).
  const proveedoresForm = useWatch({ control, name: "proveedores" });
  const [precioProducto, setPrecioProducto] = useState(() =>
    redondear(Number(producto?.precio_venta ?? 0) / (1 + IGV)),
  );
  const precioVentaNumero = Number(precioVenta) || 0;
  const igv = redondear(precioVentaNumero - precioProducto);

  function cambiarPrecioVenta(event: React.ChangeEvent<HTMLInputElement>) {
    const valor = Number(event.target.value) || 0;
    setPrecioProducto(redondear(valor / (1 + IGV)));
  }

  function cambiarPrecioProducto(event: React.ChangeEvent<HTMLInputElement>) {
    const valor = Number(event.target.value) || 0;
    const venta = redondear(valor * (1 + IGV));
    setPrecioProducto(valor);
    setValue("precio_venta", venta, { shouldDirty: true, shouldValidate: true });
  }

  // UT-55: el formulario envía los datos al endpoint de UT-54
  async function onSubmit(values: ProductoInput) {
    // Los controles bloqueados del modal no deben perder sus valores al enviar
    // (los campos disabled no forman parte del payload nativo del formulario).
    // La sección de proveedores SÍ es editable en el modal (UT-27), por eso
    // el merge respeta `values.proveedores` (no `producto.proveedores`).
    const valoresEnvio = soloCamposBasicos && producto
      ? {
          ...producto,
          nombre: values.nombre ?? producto.nombre,
          stock_minimo: values.stock_minimo ?? producto.stock_minimo,
          precio_venta: values.precio_venta ?? producto.precio_venta,
          proveedores: values.proveedores ?? producto.proveedores,
        }
      : values;
    try {
      const res = await fetch(editando ? `/api/productos/${idProducto}` : "/api/productos", {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(valoresEnvio),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        // 400 con detalles: el servidor rechazó campos concretos → se marcan en rojo
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos del producto", { description: json.error });
          return;
        }
        // 409: asociación duplicada (race con otro admin) o constraint de BD
        if (res.status === 409) {
          toast.warning("No se pudo guardar la asociación", {
            description: json.error ?? "Ya existe una asociación con ese proveedor.",
          });
          return;
        }
        // 400 sin detalles: errores de dominio de la RPC (proveedor inactivo,
        // desasociación bloqueada por compras registradas, etc.)
        if (res.status === 400 && json.error) {
          toast.error("No se pudo guardar el producto", { description: json.error });
          return;
        }
        // Cualquier otro error del backend (RLS, BD, etc.) viaja como descripción.
        toast.error(editando ? "Producto no actualizado" : "Producto no registrado", {
          description: json.error ?? `Error ${res.status} al guardar el producto`,
        });
        return;
      }

      // UT-63: el texto lo define el cliente, no se confía en json.mensaje.
      toast.success(
        editando ? "Producto actualizado exitosamente" : "Producto registrado exitosamente",
        { description: `${values.nombre} · ${values.marca}` },
      );
      if (onGuardado) onGuardado();
      else router.push("/productos");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  const num = { valueAsNumber: true } as const;

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
        <FormSection title="Información básica">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Categoría" htmlFor="id_categoria" required error={errors.id_categoria?.message}>
              {/* El selector consume GET /api/categorias?estado=activo */}
              <CategoriaSelect
                id="id_categoria"
                disabled={soloCamposBasicos}
                aria-disabled={soloCamposBasicos}
                initialCategorias={categorias}
                aria-invalid={!!errors.id_categoria}
                {...register("id_categoria", num)}
              />
            </Field>
            <Field label="Nombre del producto" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input id="nombre" placeholder="Ej: Cabernet Sauvignon Reserva" aria-invalid={!!errors.nombre} {...register("nombre")} />
            </Field>
            <Field label="Marca" htmlFor="marca" required error={errors.marca?.message}>
              <Input id="marca" placeholder="Ej: Viña Santa Rita" readOnly={soloCamposBasicos} aria-readonly={soloCamposBasicos} aria-invalid={!!errors.marca} {...register("marca")} />
            </Field>
            <Field label="Capacidad / Presentación" htmlFor="capacidad" required error={errors.capacidad?.message}>
              <Input id="capacidad" placeholder="Ej: 750 ml" readOnly={soloCamposBasicos} aria-readonly={soloCamposBasicos} aria-invalid={!!errors.capacidad} {...register("capacidad")} />
            </Field>
            <Field label="Añada / Año" htmlFor="anada" required error={errors.anada?.message}>
              <Input id="anada" type="number" inputMode="numeric" placeholder="Ej: 2022" className="font-mono" disabled={soloCamposBasicos} aria-disabled={soloCamposBasicos} aria-invalid={!!errors.anada} {...register("anada", num)} />
            </Field>
            {/* El estado se cambia únicamente desde la lista mediante
                "Dar de baja" / "Reactivar", nunca desde este formulario. */}
            <input type="hidden" {...register("estado")} />
          </div>
        </FormSection>

        <FormSection title="Stock y precios">
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              label="Stock actual"
              htmlFor="stock_actual"
              required
              error={errors.stock_actual?.message}
              hint="El stock inicia en cero y se actualiza desde Compras, Movimientos o Ajustes."
            >
              <Input
                id="stock_actual"
                type="number"
                min={0}
                step={1}
                className="font-mono"
                readOnly
                aria-readonly
                aria-invalid={!!errors.stock_actual}
                {...register("stock_actual", num)}
              />
            </Field>
            <Field
              label="Stock mínimo"
              htmlFor="stock_minimo"
              required
              error={errors.stock_minimo?.message}
              hint="Se generará una alerta cuando el stock disponible esté en o por debajo del mínimo."
            >
              <Input id="stock_minimo" type="number" min={0} step={1} className="font-mono" aria-invalid={!!errors.stock_minimo} {...register("stock_minimo", num)} />
            </Field>
            <Field
              label="Precio del producto (sin IGV)"
              htmlFor="precio_producto"
              required
              hint="Puedes modificarlo; el precio final se calcula automáticamente."
            >
              <Input
                id="precio_producto"
                type="number"
                min={0}
                step={0.01}
                className="font-mono"
                value={precioProducto}
                onChange={cambiarPrecioProducto}
                aria-label="Precio del producto sin IGV"
              />
            </Field>
            <Field
              label="IGV (18%)"
              htmlFor="igv_producto"
              hint="Se calcula automáticamente y no se puede editar."
            >
              <Input
                id="igv_producto"
                type="number"
                className="bg-slate-100 font-mono"
                value={igv}
                disabled
                aria-disabled="true"
              />
            </Field>
            <Field
              label="Precio de venta (con IGV)"
              htmlFor="precio_venta"
              required
              error={errors.precio_venta?.message}
              hint="Es el precio final que verá el cliente."
            >
              <Input
                id="precio_venta"
                type="number"
                min={0}
                step={0.01}
                className="font-mono"
                aria-invalid={!!errors.precio_venta}
                {...register("precio_venta", { ...num, onChange: cambiarPrecioVenta })}
              />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Proveedores asociados">
          <p className="text-sm text-muted">
            Si ya hay compras registradas con un proveedor, no podrás desasociarlo (las compras anuladas sí lo permiten).
          </p>
          {fields.length === 0 && (
            <p className="text-sm text-muted">Sin proveedores asociados. Puedes agregarlos ahora o después.</p>
          )}
          {fields.map((f, i) => {
            const err = errors.proveedores?.[i];
            const valorActual = Number(proveedoresForm?.[i]?.id_proveedor) || 0;
            const opciones = opcionesProveedor(proveedores, valorActual);
            return (
              <div key={f.id} className="grid items-start gap-4 md:grid-cols-[1fr_1fr_auto]">
                <Field
                  label={i === 0 ? "Proveedor principal" : `Proveedor ${i + 1}`}
                  htmlFor={`prov-${i}`}
                  required
                  error={err?.id_proveedor?.message}
                >
                  <Select
                    id={`prov-${i}`}
                    aria-invalid={!!err?.id_proveedor}
                    {...register(`proveedores.${i}.id_proveedor`, num)}
                  >
                    <option value={0}>Selecciona un proveedor…</option>
                    {opciones.map((p) => (
                      <option
                        key={p.id_proveedor}
                        value={p.id_proveedor}
                        disabled={p.estado === "inactivo"}
                        title={
                          p.estado === "inactivo"
                            ? "Proveedor inactivo: solo se conserva la asociación existente"
                            : undefined
                        }
                      >
                        {p.nombre}
                        {p.estado === "inactivo" ? " (inactivo)" : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Precio de compra (S/)" htmlFor={`pc-${i}`} required error={err?.precio_compra?.message}>
                  <Input
                    id={`pc-${i}`}
                    type="number"
                    min={0}
                    step={0.01}
                    className="font-mono"
                    aria-invalid={!!err?.precio_compra}
                    {...register(`proveedores.${i}.precio_compra`, num)}
                  />
                </Field>
                <Button
                  variant="secondary"
                  className="mt-6 px-3"
                  onClick={() => remove(i)}
                  aria-label={`Quitar proveedor ${i + 1}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            );
          })}
          <Button variant="secondary" onClick={() => append({ id_proveedor: 0, precio_compra: 0 })}>
            <Plus className="size-4" /> Asociar otro proveedor
          </Button>
        </FormSection>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
          <div>
            {editando && idProducto !== undefined && (
              <EliminarProductoButton
                idProducto={idProducto}
                nombre={producto?.nombre ?? "Producto"}
                onSuccess={onGuardado}
              />
            )}
          </div>
          <div className="flex items-center gap-3">
            {onCancel ? (
              <Button variant="secondary" type="button" onClick={onCancel}>Cancelar</Button>
            ) : (
              <LinkButton href="/productos" variant="secondary">Cancelar</LinkButton>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Guardando…" : editando ? "Guardar cambios" : "Guardar producto"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
