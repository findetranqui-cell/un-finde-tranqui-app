"use client";

import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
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

/** UT-14 (registrar) y UT-16 (modificar): mismo formulario, distinto modo. */
export function ProductoForm({
  categorias,
  proveedores,
  producto,
  idProducto,
}: {
  categorias: Categoria[];
  proveedores: Proveedor[];
  producto?: ProductoInput;
  idProducto?: number;
}) {
  const router = useRouter();
  const editando = idProducto !== undefined;

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductoInput>({
    resolver: zodResolver(productoSchema),
    defaultValues: producto ?? VACIO,
    mode: "onTouched", // valida en línea al salir de cada campo
  });

  const { fields, append, remove } = useFieldArray({ control, name: "proveedores" });

  // UT-55: el formulario envía los datos al endpoint de UT-54
  async function onSubmit(values: ProductoInput) {
    try {
      const res = await fetch(editando ? `/api/productos/${idProducto}` : "/api/productos", {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        // 400 con detalles: el servidor rechazó campos concretos → se marcan en rojo
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos del producto", { description: json.error });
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
      router.push("/productos");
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
                initialCategorias={categorias}
                aria-invalid={!!errors.id_categoria}
                {...register("id_categoria", num)}
              />
            </Field>
            <Field label="Nombre del producto" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input id="nombre" placeholder="Ej: Cabernet Sauvignon Reserva" aria-invalid={!!errors.nombre} {...register("nombre")} />
            </Field>
            <Field label="Marca" htmlFor="marca" required error={errors.marca?.message}>
              <Input id="marca" placeholder="Ej: Viña Santa Rita" aria-invalid={!!errors.marca} {...register("marca")} />
            </Field>
            <Field label="Capacidad / Presentación" htmlFor="capacidad" required error={errors.capacidad?.message}>
              <Input id="capacidad" placeholder="Ej: 750 ml" aria-invalid={!!errors.capacidad} {...register("capacidad")} />
            </Field>
            <Field label="Añada / Año" htmlFor="anada" required error={errors.anada?.message}>
              <Input id="anada" type="number" inputMode="numeric" placeholder="Ej: 2022" className="font-mono" aria-invalid={!!errors.anada} {...register("anada", num)} />
            </Field>
            <Field label="Estado" htmlFor="estado" required error={errors.estado?.message}>
              <Select id="estado" {...register("estado")}>
                <option value="activo">Activo</option>
                <option value="inactivo">Inactivo</option>
              </Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title="Stock y precios">
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              label="Stock actual"
              htmlFor="stock_actual"
              required
              error={errors.stock_actual?.message}
              hint={editando ? "Para cambiar el stock usa Movimientos o Ajustes." : undefined}
            >
              <Input
                id="stock_actual"
                type="number"
                min={0}
                step={1}
                className="font-mono"
                readOnly={editando}
                aria-readonly={editando}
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
            <Field label="Precio de venta (S/)" htmlFor="precio_venta" required error={errors.precio_venta?.message}>
              <Input id="precio_venta" type="number" min={0} step={0.01} className="font-mono" aria-invalid={!!errors.precio_venta} {...register("precio_venta", num)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Proveedores asociados">
          {fields.length === 0 && (
            <p className="text-sm text-muted">Sin proveedores asociados. Puedes agregarlos ahora o después.</p>
          )}
          {fields.map((f, i) => {
            const err = errors.proveedores?.[i];
            return (
              <div key={f.id} className="grid items-start gap-4 md:grid-cols-[1fr_1fr_auto]">
                <Field
                  label={i === 0 ? "Proveedor principal" : `Proveedor ${i + 1}`}
                  htmlFor={`prov-${i}`}
                  required
                  error={err?.id_proveedor?.message}
                >
                  <Select id={`prov-${i}`} aria-invalid={!!err?.id_proveedor} {...register(`proveedores.${i}.id_proveedor`, num)}>
                    <option value={0}>Selecciona un proveedor…</option>
                    {proveedores.map((p) => (
                      <option key={p.id_proveedor} value={p.id_proveedor}>{p.nombre}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Precio de compra (S/)" htmlFor={`pc-${i}`} required error={err?.precio_compra?.message}>
                  <Input id={`pc-${i}`} type="number" min={0} step={0.01} className="font-mono" aria-invalid={!!err?.precio_compra} {...register(`proveedores.${i}.precio_compra`, num)} />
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

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          <LinkButton href="/productos" variant="secondary">Cancelar</LinkButton>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Guardando…" : editando ? "Guardar cambios" : "Guardar producto"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
