"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { proveedorSchema, type ProveedorInput } from "@/lib/validations";
import { Field, FormSection, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const VACIO: ProveedorInput = {
  nombre: "",
  ruc: "",
  direccion: "",
  contacto: "",
  telefono: "",
  email: "",
  estado: "activo",
};

/** Registrar y modificar proveedor: mismo formulario, distinto modo. */
export function ProveedorForm({
  proveedor,
  idProveedor,
  onGuardado,
  onCancel,
}: {
  proveedor?: ProveedorInput;
  idProveedor?: number;
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const editando = idProveedor !== undefined;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProveedorInput>({
    resolver: zodResolver(proveedorSchema),
    defaultValues: proveedor ?? VACIO,
    mode: "onTouched", // valida en línea al salir de cada campo
  });

  async function onSubmit(values: ProveedorInput) {
    try {
      const res = await fetch(editando ? `/api/proveedores/${idProveedor}` : "/api/proveedores", {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error ?? `Error ${res.status} al guardar el proveedor`);
        return;
      }
      toast.success(json.mensaje ?? "Proveedor guardado");
      if (onGuardado) onGuardado();
      else router.push("/proveedores");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-8">
        <FormSection title="Datos del proveedor">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre o razón social" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input id="nombre" placeholder="Ej: Distribuidora Don José" aria-invalid={!!errors.nombre} {...register("nombre")} />
            </Field>
            <Field label="RUC" htmlFor="ruc" required error={errors.ruc?.message} hint="Obligatorio; 11 dígitos">
              <Input id="ruc" inputMode="numeric" maxLength={11} placeholder="Ej: 20481234567" className="font-mono" aria-invalid={!!errors.ruc} {...register("ruc")} />
            </Field>
            {editando ? (
              <Field label="Estado" htmlFor="estado" required error={errors.estado?.message}>
                <Select id="estado" {...register("estado")}>
                  <option value="activo">Activo</option>
                  <option value="inactivo">Inactivo</option>
                </Select>
              </Field>
            ) : (
              <input type="hidden" value="activo" {...register("estado")} />
            )}
          </div>
        </FormSection>

        <FormSection title="Datos de contacto">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Persona de contacto" htmlFor="contacto" required error={errors.contacto?.message} hint="Obligatorio">
              <Input id="contacto" placeholder="Ej: José Pérez" aria-invalid={!!errors.contacto} {...register("contacto")} />
            </Field>
            <Field label="Teléfono" htmlFor="telefono" required error={errors.telefono?.message} hint="Obligatorio">
              <Input
                id="telefono"
                type="tel"
                inputMode="tel"
                placeholder="Ej: 987 654 321"
                className="font-mono"
                aria-invalid={!!errors.telefono}
                {...register("telefono")}
              />
            </Field>
            <Field label="Correo electrónico" htmlFor="email" required error={errors.email?.message} hint="Obligatorio">
              <Input
                id="email"
                type="email"
                inputMode="email"
                placeholder="Ej: ventas@proveedor.com"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
            </Field>
            <Field label="Dirección" htmlFor="direccion" error={errors.direccion?.message} hint="Opcional">
              <Input id="direccion" placeholder="Ej: Av. Los Laureles 145, Lima" aria-invalid={!!errors.direccion} {...register("direccion")} />
            </Field>
          </div>
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          {onCancel ? (
            <Button variant="secondary" type="button" onClick={onCancel}>Cancelar</Button>
          ) : (
            <LinkButton href="/proveedores" variant="secondary">Cancelar</LinkButton>
          )}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Guardando…" : editando ? "Guardar cambios" : "Guardar proveedor"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
