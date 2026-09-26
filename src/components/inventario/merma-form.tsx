"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { MOTIVOS_MERMA, mermaSchema, type MermaInput } from "@/lib/validations";
import { registrarMerma } from "@/app/actions/inventario";
import { ahoraLocal, formatSoles } from "@/lib/utils";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { ProductoSelect, type ProductoOpcion } from "./producto-select";

/** UT-21 / UT-22: Registrar merma y descontar stock automáticamente. */
export function MermaForm({ productos, usuario }: { productos: ProductoOpcion[]; usuario: string }) {
  const router = useRouter();

  const schema = mermaSchema.superRefine((v, ctx) => {
    const p = productos.find((x) => x.id_producto === v.id_producto);
    if (p && v.cantidad > p.stock_actual) {
      ctx.addIssue({ code: "custom", path: ["cantidad"], message: `No puede superar el stock actual (${p.stock_actual})` });
    }
  });

  const {
    register,
    control,
    setValue,
    getFieldState,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<MermaInput>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { id_producto: 0, cantidad: 1, fecha: ahoraLocal(), motivo: "", costo_unitario: 0, observaciones: "" },
  });

  const [idProducto, cantidad, costo] = useWatch({ control, name: ["id_producto", "cantidad", "costo_unitario"] });
  const producto = productos.find((p) => p.id_producto === Number(idProducto));
  const cant = Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 0;
  const total = cant * (Number.isFinite(costo) ? costo : 0);

  // Sugerencia: al elegir producto, si el usuario no tocó el costo, se precarga.
  // TODO: usar precio_compra de producto_proveedor en lugar del precio de venta.
  useEffect(() => {
    if (producto && !getFieldState("costo_unitario").isDirty) {
      setValue("costo_unitario", producto.precio_venta);
    }
  }, [producto, setValue, getFieldState]);

  async function onSubmit(values: MermaInput) {
    const res = await registrarMerma(values);
    if (!res.ok) return void toast.error(res.error);
    toast.success(res.mensaje);
    router.push("/mermas");
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <Field
          label="Producto afectado"
          htmlFor="id_producto"
          required
          error={errors.id_producto?.message}
          hint={producto ? `Stock actual: ${producto.stock_actual} unidades` : undefined}
        >
          <ProductoSelect id="id_producto" productos={productos} aria-invalid={!!errors.id_producto} {...register("id_producto", { valueAsNumber: true })} />
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cantidad perdida" htmlFor="cantidad" required error={errors.cantidad?.message}>
            <Input id="cantidad" type="number" min={1} step={1} className="font-mono" aria-invalid={!!errors.cantidad} {...register("cantidad", { valueAsNumber: true })} />
          </Field>
          <Field label="Fecha" htmlFor="fecha" required error={errors.fecha?.message}>
            <Input id="fecha" type="datetime-local" max={ahoraLocal()} className="font-mono" aria-invalid={!!errors.fecha} {...register("fecha")} />
          </Field>
        </div>

        <Field label="Motivo" htmlFor="motivo" required error={errors.motivo?.message}>
          <Select id="motivo" aria-invalid={!!errors.motivo} {...register("motivo")}>
            <option value="">Selecciona un motivo…</option>
            {MOTIVOS_MERMA.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Costo unitario (S/)"
            htmlFor="costo_unitario"
            required
            error={errors.costo_unitario?.message}
            hint={<>Costo total de la merma: <strong className="font-mono">{formatSoles(total)}</strong></>}
          >
            <Input id="costo_unitario" type="number" min={0} step={0.01} className="font-mono" aria-invalid={!!errors.costo_unitario} {...register("costo_unitario", { valueAsNumber: true })} />
          </Field>
        </div>

        <Field label="Observaciones" htmlFor="observaciones">
          <Textarea id="observaciones" placeholder="Describe las circunstancias de la merma…" {...register("observaciones")} />
        </Field>

        {producto && cant > 0 && (
          <Alert tone="warning">
            Al guardar, el stock actual del producto disminuirá automáticamente en{" "}
            <strong className="font-mono">{cant}</strong> {cant === 1 ? "unidad" : "unidades"} (
            {producto.stock_actual} → {producto.stock_actual - cant}).
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-muted">Responsable: {usuario}</p>
          <div className="flex gap-3">
            <LinkButton href="/mermas" variant="secondary">Cancelar</LinkButton>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Registrando…" : "Registrar merma"}</Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
