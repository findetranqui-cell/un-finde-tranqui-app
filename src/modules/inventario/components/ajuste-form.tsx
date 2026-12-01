"use client";

import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { MOTIVOS_AJUSTE, ajusteSchema, type AjusteInput } from "@/modules/inventario/inventario.schema";
import { registrarAjuste } from "@/modules/inventario/inventario.actions";
import { ahoraLocal } from "@/shared/utils";
import { Field, Input, Select, Textarea } from "@/shared/ui/field";
import { Button, LinkButton } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Alert } from "@/shared/ui/alert";
import { ProductoSelect, type ProductoOpcion } from "./producto-select";

/**
 * @deprecated UT-25/UT-29 (single-product).
 *
 * Reemplazado por `AjusteEspecialForm` (UT-35), que soporta varias filas
 * con autocompletado de producto, impacto neto en vivo y confirmación en
 * modal. Este componente se conserva hasta la limpieza posterior (Fase 11)
 * para no romper consumidores externos; no se debe usar en pantallas
 * nuevas.
 */
export function AjusteForm({ productos, usuario }: { productos: ProductoOpcion[]; usuario: string }) {
  const router = useRouter();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AjusteInput>({
    resolver: zodResolver(ajusteSchema),
    mode: "onTouched",
    defaultValues: { id_producto: 0, stock_fisico: 0, motivo: "", fecha: ahoraLocal(), observaciones: "" },
  });

  const [idProducto, stockFisico] = useWatch({ control, name: ["id_producto", "stock_fisico"] });
  const producto = productos.find((p) => p.id_producto === Number(idProducto));
  const fisicoValido = Number.isInteger(stockFisico) && stockFisico >= 0;
  const diferencia = producto && fisicoValido ? stockFisico - producto.stock_actual : null;

  async function onSubmit(values: AjusteInput) {
    const res = await registrarAjuste(values);
    if (!res.ok) return void toast.error(res.error);
    toast.success(res.mensaje);
    router.push("/ajustes");
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <Field label="Producto a ajustar" htmlFor="id_producto" required error={errors.id_producto?.message}>
          <ProductoSelect id="id_producto" productos={productos} aria-invalid={!!errors.id_producto} {...register("id_producto", { valueAsNumber: true })} />
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Stock anterior (sistema)" htmlFor="stock_anterior" hint="Se toma automáticamente del inventario registrado.">
            <Input
              id="stock_anterior"
              readOnly
              aria-readonly
              className="font-mono"
              value={producto ? `${producto.stock_actual} unidades` : "—"}
            />
          </Field>
          <Field
            label="Stock físico contado"
            htmlFor="stock_fisico"
            required
            error={errors.stock_fisico?.message}
            hint="Cantidad real encontrada en el conteo físico."
          >
            <Input id="stock_fisico" type="number" min={0} step={1} className="font-mono" aria-invalid={!!errors.stock_fisico} {...register("stock_fisico", { valueAsNumber: true })} />
          </Field>
        </div>

        {producto && diferencia !== null && (
          <Alert
            tone={diferencia === 0 ? "success" : diferencia < 0 ? "danger" : "warning"}
            title={
              diferencia === 0
                ? "Sin diferencia"
                : `Diferencia calculada: ${diferencia > 0 ? "+" : ""}${diferencia} unidades (${diferencia < 0 ? "faltante" : "sobrante"})`
            }
          >
            El stock actual se actualizará de <strong className="font-mono">{producto.stock_actual}</strong> a{" "}
            <strong className="font-mono">{stockFisico}</strong>.
          </Alert>
        )}

        <Field label="Motivo del ajuste" htmlFor="motivo" required error={errors.motivo?.message}>
          <Select id="motivo" aria-invalid={!!errors.motivo} {...register("motivo")}>
            <option value="">Selecciona un motivo…</option>
            {MOTIVOS_AJUSTE.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Fecha del ajuste" htmlFor="fecha" required error={errors.fecha?.message}>
            <Input id="fecha" type="datetime-local" max={ahoraLocal()} className="font-mono" aria-invalid={!!errors.fecha} {...register("fecha")} />
          </Field>
        </div>

        <Field label="Observaciones" htmlFor="observaciones">
          <Textarea id="observaciones" placeholder="Detalle del conteo o circunstancias del ajuste…" {...register("observaciones")} />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-muted">Responsable: {usuario}</p>
          <div className="flex gap-3">
            <LinkButton href="/ajustes" variant="secondary">Cancelar</LinkButton>
            <Button type="submit" disabled={isSubmitting || diferencia === 0}>
              {isSubmitting ? "Confirmando…" : "Confirmar ajuste"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
