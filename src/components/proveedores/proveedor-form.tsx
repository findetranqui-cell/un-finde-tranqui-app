"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { proveedorSchema, type ProveedorInput } from "@/lib/validations";
import { avisarCamposPendientes, marcarErroresDelServidor } from "@/lib/notificaciones";
import { Field, FormSection, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const VACIO: ProveedorInput = {
  nombre: "",
  contacto: "",
  telefono: "",
  email: "",
  estado: "activo",
};

/** Registrar y modificar proveedor: mismo formulario, distinto modo. */
export function ProveedorForm({
  proveedor,
  idProveedor,
}: {
  proveedor?: ProveedorInput;
  idProveedor?: number;
}) {
  const router = useRouter();
  const editando = idProveedor !== undefined;

  const {
    register,
    handleSubmit,
    setError,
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
        // 400 con detalles: el servidor rechazó campos concretos → se marcan en rojo
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos del proveedor", { description: json.error });
          return;
        }
        // 409: nombre repetido → se marca en el campo Nombre
        if (res.status === 409) {
          setError("nombre", { type: "server", message: json.error ?? "Ya existe un proveedor con ese nombre" }, { shouldFocus: true });
          toast.warning("Ya existe un proveedor con ese nombre", { description: "Usa un nombre o razón social distinto." });
          return;
        }
        toast.error(editando ? "Proveedor no actualizado" : "Proveedor no registrado", {
          description: json.error ?? `Error ${res.status} al guardar el proveedor`,
        });
        return;
      }
      toast.success(
        editando ? "Proveedor actualizado exitosamente" : "Proveedor registrado exitosamente",
        { description: values.nombre },
      );
      router.push("/proveedores");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
        <FormSection title="Datos del proveedor">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre o razón social" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input id="nombre" placeholder="Ej: Distribuidora Don José" aria-invalid={!!errors.nombre} {...register("nombre")} />
            </Field>
            <Field label="Estado" htmlFor="estado" required error={errors.estado?.message}>
              <Select id="estado" {...register("estado")}>
                <option value="activo">Activo</option>
                <option value="inactivo">Inactivo</option>
              </Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title="Datos de contacto">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Persona de contacto" htmlFor="contacto" error={errors.contacto?.message} hint="Opcional">
              <Input id="contacto" placeholder="Ej: José Pérez" aria-invalid={!!errors.contacto} {...register("contacto")} />
            </Field>
            <Field label="Teléfono" htmlFor="telefono" error={errors.telefono?.message} hint="Opcional">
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
            <Field label="Correo electrónico" htmlFor="email" error={errors.email?.message} hint="Opcional">
              <Input
                id="email"
                type="email"
                inputMode="email"
                placeholder="Ej: ventas@proveedor.com"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
            </Field>
          </div>
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          <LinkButton href="/proveedores" variant="secondary">Cancelar</LinkButton>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Guardando…" : editando ? "Guardar cambios" : "Guardar proveedor"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
