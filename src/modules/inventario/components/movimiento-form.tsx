"use client";

import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { toast } from "sonner";
import { MOTIVOS_MOVIMIENTO, movimientoSchema, type MovimientoInput } from "@/modules/inventario/inventario.schema";
import { registrarMovimiento } from "@/modules/inventario/inventario.actions";
import { ahoraLocal, cn } from "@/shared/utils";
import { Field, Input, Select, Textarea } from "@/shared/ui/field";
import { Button, LinkButton } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Alert } from "@/shared/ui/alert";
import { ProductoSelect, type ProductoOpcion } from "./producto-select";

/** UT-30: Registrar movimiento de inventario (entrada o salida). */
export function MovimientoForm({
  productos,
  usuario,
  productoInicial,
  tipoInicial = "entrada",
}: {
  productos: ProductoOpcion[];
  usuario: string;
  productoInicial?: number;
  tipoInicial?: "entrada" | "salida";
}) {
  const router = useRouter();

  // Regla extra del lado del cliente: no permitir salidas mayores al stock.
  const schema = movimientoSchema.superRefine((v, ctx) => {
    const p = productos.find((x) => x.id_producto === v.id_producto);
    if (p && v.tipo === "salida" && v.cantidad > p.stock_actual) {
      ctx.addIssue({
        code: "custom",
        path: ["cantidad"],
        message: `Stock insuficiente: solo hay ${p.stock_actual} unidades`,
      });
    }
  });

  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<MovimientoInput>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      tipo: tipoInicial,
      id_producto: productoInicial ?? 0,
      cantidad: 1,
      fecha: ahoraLocal(),
      motivo: "",
      observaciones: "",
    },
  });

  const [tipo, idProducto, cantidad] = useWatch({ control, name: ["tipo", "id_producto", "cantidad"] });
  const producto = productos.find((p) => p.id_producto === Number(idProducto));
  const cant = Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 0;
  const stockDespues = producto ? producto.stock_actual + (tipo === "entrada" ? cant : -cant) : null;

  async function onSubmit(values: MovimientoInput) {
    const res = await registrarMovimiento(values);
    if (!res.ok) return void toast.error(res.error);
    toast.success(res.mensaje);
    router.push("/movimientos");
  }

  const tipoBtn = (valor: "entrada" | "salida", label: string, Icon: typeof ArrowDownToLine) => (
    <button
      type="button"
      role="radio"
      aria-checked={tipo === valor}
      onClick={() => {
        setValue("tipo", valor, { shouldValidate: true });
        setValue("motivo", "");
      }}
      className={cn(
        "flex h-10 flex-1 items-center justify-center gap-2 rounded-[6px] border text-sm font-medium transition-colors",
        tipo === valor
          ? "border-navy bg-navy text-white"
          : "border-border bg-white text-slate-700 hover:border-brand-hover hover:bg-brand-tint",
      )}
    >
      <Icon className="size-4" /> {label}
    </button>
  );

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-slate-700">
            Tipo de movimiento<span className="text-danger"> *</span>
          </p>
          <div role="radiogroup" aria-label="Tipo de movimiento" className="flex gap-3">
            {tipoBtn("entrada", "Entrada", ArrowDownToLine)}
            {tipoBtn("salida", "Salida", ArrowUpFromLine)}
          </div>
        </div>

        <Field
          label="Producto"
          htmlFor="id_producto"
          required
          error={errors.id_producto?.message}
          hint={producto ? `Stock actual del producto seleccionado: ${producto.stock_actual} unidades` : undefined}
        >
          <ProductoSelect
            id="id_producto"
            productos={productos}
            aria-invalid={!!errors.id_producto}
            {...register("id_producto", { valueAsNumber: true })}
          />
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cantidad" htmlFor="cantidad" required error={errors.cantidad?.message} hint="Solo números enteros positivos.">
            <Input id="cantidad" type="number" min={1} step={1} className="font-mono" aria-invalid={!!errors.cantidad} {...register("cantidad", { valueAsNumber: true })} />
          </Field>
          <Field label="Fecha del movimiento" htmlFor="fecha" required error={errors.fecha?.message}>
            <Input id="fecha" type="datetime-local" max={ahoraLocal()} className="font-mono" aria-invalid={!!errors.fecha} {...register("fecha")} />
          </Field>
        </div>

        <Field label="Motivo" htmlFor="motivo" required error={errors.motivo?.message}>
          <Select id="motivo" aria-invalid={!!errors.motivo} {...register("motivo")}>
            <option value="">Selecciona un motivo…</option>
            {MOTIVOS_MOVIMIENTO[tipo].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
        </Field>

        <Field label="Observaciones" htmlFor="observaciones" error={errors.observaciones?.message}>
          <Textarea id="observaciones" placeholder="Detalles adicionales del movimiento (opcional)" {...register("observaciones")} />
        </Field>

        {producto && stockDespues !== null && (
          <Alert tone={stockDespues < 0 ? "danger" : "info"} title="Vista previa">
            Stock actual <strong className="font-mono">{producto.stock_actual}</strong> → stock después del
            movimiento <strong className="font-mono">{stockDespues}</strong> unidades.
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-muted">Responsable: {usuario}</p>
          <div className="flex gap-3">
            <LinkButton href="/movimientos" variant="secondary">Cancelar</LinkButton>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Registrando…" : "Registrar movimiento"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
