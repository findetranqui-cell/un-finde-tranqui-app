"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { proveedorSchema, type ProveedorInput } from "@/lib/validations";
import { rucEsValido, type DatosRuc } from "@/lib/ruc";
import { revisarTelefono } from "@/lib/contacto";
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
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProveedorInput>({
    resolver: zodResolver(proveedorSchema),
    defaultValues: proveedor ?? VACIO,
    mode: "onTouched", // valida en línea al salir de cada campo
  });

  // --- Autocompletado por RUC (SUNAT) ---
  const [consultandoRuc, setConsultandoRuc] = useState(false);
  const [avisoRuc, setAvisoRuc] = useState<string | null>(null);
  const ultimoRuc = useRef<string>(proveedor?.ruc ?? "");

  async function buscarRuc(ruc: string) {
    if (ruc === ultimoRuc.current) return; // no repetir la misma consulta
    ultimoRuc.current = ruc;
    setAvisoRuc(null);

    if (!rucEsValido(ruc)) {
      setError("ruc", { message: "RUC inválido: revisa los dígitos" });
      return;
    }

    setConsultandoRuc(true);
    try {
      const res = await fetch(`/api/ruc?numero=${ruc}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.warning(json.error ?? "No se encontraron datos para ese RUC");
        return;
      }
      const datos = json as DatosRuc;
      const opciones = { shouldValidate: true, shouldDirty: true };
      setValue("nombre", datos.nombre, opciones);
      if (datos.direccion) setValue("direccion", datos.direccion, opciones);
      toast.success("Datos completados desde SUNAT");

      if (datos.estado !== "ACTIVO" || datos.condicion !== "HABIDO") {
        setAvisoRuc(`Atención: en SUNAT figura ${datos.estado || "sin estado"} / ${datos.condicion || "sin condición"}`);
      }
    } catch {
      toast.warning("No se pudo consultar SUNAT. Completa los datos a mano.");
    } finally {
      setConsultandoRuc(false);
    }
  }

  // --- Verificación de teléfono y correo reales ---
  const cacheEmail = useRef(new Map<string, string | null>());

  /** Devuelve el mensaje de error del correo, o null si es válido. */
  async function revisarEmail(email: string): Promise<string | null> {
    const e = email.trim().toLowerCase();
    if (!e) return null;
    if (cacheEmail.current.has(e)) return cacheEmail.current.get(e) ?? null;
    try {
      const res = await fetch(`/api/validar-email?email=${encodeURIComponent(e)}`);
      const json = await res.json();
      const resultado = json.valido ? null : (json.motivo ?? "El correo no es válido");
      cacheEmail.current.set(e, resultado);
      return resultado;
    } catch {
      return null; // sin conexión: no bloqueamos
    }
  }

  async function onSubmit(values: ProveedorInput) {
    const errorTelefono = revisarTelefono(values.telefono ?? "");
    const errorEmail = await revisarEmail(values.email ?? "");
    if (errorTelefono) setError("telefono", { message: errorTelefono }, { shouldFocus: true });
    if (errorEmail) setError("email", { message: errorEmail }, { shouldFocus: !errorTelefono });
    if (errorTelefono || errorEmail) {
      toast.warning("Revisa el teléfono y el correo del proveedor");
      return;
    }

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
            <Field
              label="RUC"
              htmlFor="ruc"
              required
              error={errors.ruc?.message}
              hint={consultandoRuc ? "Consultando SUNAT…" : avisoRuc ?? "Obligatorio; 11 dígitos. Completa nombre y dirección solo."}
            >
              <Input
                id="ruc"
                inputMode="numeric"
                maxLength={11}
                placeholder="Ej: 20481234567"
                className="font-mono"
                aria-invalid={!!errors.ruc}
                {...register("ruc", {
                  onChange: (e) => {
                    const soloDigitos = e.target.value.replace(/\D/g, "");
                    if (soloDigitos !== e.target.value) setValue("ruc", soloDigitos);
                    if (soloDigitos.length === 11) buscarRuc(soloDigitos);
                    else ultimoRuc.current = "";
                  },
                })}
              />
            </Field>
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
            <Field label="Persona de contacto" htmlFor="contacto" required error={errors.contacto?.message} hint="Obligatorio">
              <Input id="contacto" placeholder="Ej: José Pérez" aria-invalid={!!errors.contacto} {...register("contacto")} />
            </Field>
            <Field label="Teléfono" htmlFor="telefono" required error={errors.telefono?.message} hint="Obligatorio; celular o fijo peruano real">
              <Input
                id="telefono"
                type="tel"
                inputMode="tel"
                placeholder="Ej: 987 654 321"
                className="font-mono"
                aria-invalid={!!errors.telefono}
                {...register("telefono", {
                  onBlur: (e) => {
                    const valor = e.target.value;
                    setTimeout(() => {
                      const mensaje = revisarTelefono(valor);
                      if (mensaje) setError("telefono", { message: mensaje });
                    }, 0);
                  },
                })}
              />
            </Field>
            <Field label="Correo electrónico" htmlFor="email" required error={errors.email?.message} hint="Obligatorio; se verifica que el dominio exista">
              <Input
                id="email"
                type="email"
                inputMode="email"
                placeholder="Ej: ventas@proveedor.com"
                aria-invalid={!!errors.email}
                {...register("email", {
                  onBlur: (e) => {
                    const valor = e.target.value;
                    setTimeout(async () => {
                      const mensaje = await revisarEmail(valor);
                      if (mensaje) setError("email", { message: mensaje });
                    }, 0);
                  },
                })}
              />
            </Field>
            <Field label="Dirección" htmlFor="direccion" error={errors.direccion?.message} hint="Se completa con el RUC; puedes editarla">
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