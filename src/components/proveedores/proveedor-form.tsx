"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { proveedorSchema, type ProveedorInput } from "@/lib/validations";
import { rucEsValido, type DatosRuc } from "@/lib/ruc";
import { revisarTelefono } from "@/lib/contacto";
import { avisarCamposPendientes, marcarErroresDelServidor } from "@/lib/notificaciones";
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
  // true cuando nombre y estado vienen de SUNAT: quedan bloqueados hasta cambiar el RUC
  const [bloqueadoSunat, setBloqueadoSunat] = useState(false);
  // Dirección según SUNAT: "fiscal" (bloqueada), "persona_natural" o "sin_direccion" (se completa a mano)
  const [direccionSunat, setDireccionSunat] = useState<"fiscal" | "persona_natural" | "sin_direccion" | null>(null);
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
        setBloqueadoSunat(false); // sin datos de SUNAT: se completa a mano
        setDireccionSunat(null);
        toast.warning(json.error ?? "No se encontraron datos para ese RUC");
        return;
      }
      const datos = json as DatosRuc;
      const opciones = { shouldValidate: true, shouldDirty: true };
      setValue("nombre", datos.nombre, opciones);
      if (datos.direccion) setValue("direccion", datos.direccion, opciones);
      setDireccionSunat(datos.direccion ? "fiscal" : ruc.startsWith("10") ? "persona_natural" : "sin_direccion");
      setValue("estado", datos.estado === "ACTIVO" ? "activo" : "inactivo", opciones);
      setBloqueadoSunat(true);
      toast.success("Datos completados desde SUNAT");

      if (datos.estado !== "ACTIVO" || datos.condicion !== "HABIDO") {
        setAvisoRuc(`Atención: en SUNAT figura ${datos.estado || "sin estado"} / ${datos.condicion || "sin condición"}`);
      }
    } catch {
      setBloqueadoSunat(false);
      setDireccionSunat(null);
      toast.warning("No se pudo consultar SUNAT. Completa los datos a mano.");
    } finally {
      setConsultandoRuc(false);
    }
  }

  // --- Verificación de teléfono y correo reales ---
  const cacheEmail = useRef(new Map<string, string | null>());
  const cacheTelefono = useRef(new Map<string, string | null>());

  /** Revisión local inmediata y luego consulta al servidor (Abstract). Null si es válido. */
  async function revisarTelefonoReal(telefono: string): Promise<string | null> {
    const local = revisarTelefono(telefono);
    if (local) return local;
    const t = telefono.replace(/\D/g, "");
    if (!t) return null;
    if (cacheTelefono.current.has(t)) return cacheTelefono.current.get(t) ?? null;
    try {
      const res = await fetch(`/api/validar-telefono?telefono=${encodeURIComponent(t)}`);
      const json = await res.json();
      const resultado = json.valido ? null : (json.motivo ?? "El teléfono no es válido");
      cacheTelefono.current.set(t, resultado);
      return resultado;
    } catch {
      return null; // sin conexión: no bloqueamos
    }
  }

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
    const [errorTelefono, errorEmail] = await Promise.all([
      revisarTelefonoReal(values.telefono ?? ""),
      revisarEmail(values.email ?? ""),
    ]);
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
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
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
                    if (bloqueadoSunat && soloDigitos !== ultimoRuc.current) {
                      // cambió el RUC: los datos de SUNAT ya no corresponden
                      setBloqueadoSunat(false);
                      setAvisoRuc(null);
                      setDireccionSunat(null);
                      setValue("nombre", "");
                      setValue("direccion", "");
                      setValue("estado", "activo");
                    }
                    if (soloDigitos.length === 11) buscarRuc(soloDigitos);
                    else ultimoRuc.current = "";
                  },
                })}
              />
            </Field>
            <Field
              label="Nombre o razón social"
              htmlFor="nombre"
              required
              error={errors.nombre?.message}
              hint={bloqueadoSunat ? "Dato de SUNAT; cambia el RUC para modificarlo" : undefined}
            >
              <Input
                id="nombre"
                placeholder="Ej: Distribuidora Don José"
                readOnly={bloqueadoSunat}
                aria-readonly={bloqueadoSunat}
                aria-invalid={!!errors.nombre}
                {...register("nombre")}
              />
            </Field>
            {editando ? (
              <Field
                label="Estado"
                htmlFor="estado"
                required
                error={errors.estado?.message}
                hint={bloqueadoSunat ? "Según el estado del RUC en SUNAT" : undefined}
              >
                <Select
                  id="estado"
                  aria-readonly={bloqueadoSunat}
                  tabIndex={bloqueadoSunat ? -1 : undefined}
                  className={bloqueadoSunat ? "pointer-events-none" : undefined}
                  onKeyDown={(e) => { if (bloqueadoSunat && e.key !== "Tab") e.preventDefault(); }}
                  {...register("estado")}
                >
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
                    setTimeout(async () => {
                      const mensaje = await revisarTelefonoReal(valor);
                      if (mensaje) setError("telefono", { message: mensaje });
                    }, 0);
                  },
                })}
              />
            </Field>
            <Field label="Correo electrónico" htmlFor="email" required error={errors.email?.message} hint="Obligatorio; se verifica que el correo exista">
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
            <Field label="Dirección" htmlFor="direccion" error={errors.direccion?.message} hint={
                direccionSunat === "fiscal"
                  ? "Domicilio fiscal según SUNAT; cambia el RUC para modificarlo"
                  : direccionSunat === "persona_natural"
                    ? "Es persona natural, no cuenta con domicilio fiscal. Puedes ingresar una dirección de contacto"
                    : direccionSunat === "sin_direccion"
                      ? "SUNAT no tiene dirección registrada para este RUC; complétala a mano"
                      : "Se completa con el RUC"
              }>
              <Input
                id="direccion"
                placeholder={direccionSunat === "persona_natural" ? "Sin domicilio fiscal (opcional)" : "Ej: Av. Los Laureles 145, Lima"}
                readOnly={direccionSunat === "fiscal"}
                aria-readonly={direccionSunat === "fiscal"}
                aria-invalid={!!errors.direccion}
                {...register("direccion")}
              />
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
