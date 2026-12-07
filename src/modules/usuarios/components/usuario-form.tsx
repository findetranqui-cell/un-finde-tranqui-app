"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  type ActualizarUsuarioFormInput,
  type ActualizarUsuarioInput,
  type CrearUsuarioFormInput,
  type CrearUsuarioInput,
} from "@/modules/usuarios/usuarios.schema";
import {
  DESCRIPCION_ROL,
  ETIQUETA_ROL,
  ROLES_ASIGNABLES,
  type RolUsuario,
} from "@/modules/usuarios/usuarios.types";
import { avisarCamposPendientes, marcarErroresDelServidor } from "@/shared/utils/notificaciones";
import { Field, FormSection, Input, Select } from "@/shared/ui/field";
import { Button, LinkButton } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export interface DatosUsuarioForm {
  nombre: string;
  email: string;
  rol: RolUsuario;
}

function generarPasswordTemporal(longitud = 10): string {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const bytes = new Uint32Array(longitud);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join("");
}

/**
 * Formulario de usuario en dos modos:
 *   - Creación (`idUsuario === undefined`): nombre, email, rol operativo y contraseña inicial.
 *   - Edición (`idUsuario !== undefined`): nombre, rol y nueva contraseña opcional.
 */
export function UsuarioForm({
  usuario,
  idUsuario,
  esCuentaPropia = false,
  onGuardado,
  onCancel,
}: {
  usuario?: DatosUsuarioForm;
  idUsuario?: string;
  esCuentaPropia?: boolean;
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  if (idUsuario !== undefined && usuario) {
    return (
      <EditarUsuarioForm
        idUsuario={idUsuario}
        usuario={usuario}
        esCuentaPropia={esCuentaPropia}
        onGuardado={onGuardado}
        onCancel={onCancel}
      />
    );
  }

  return <CrearUsuarioForm onGuardado={onGuardado} onCancel={onCancel} />;
}

function CrearUsuarioForm({
  onGuardado,
  onCancel,
}: {
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [mostrarPassword, setMostrarPassword] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CrearUsuarioFormInput, unknown, CrearUsuarioInput>({
    resolver: zodResolver(crearUsuarioSchema),
    defaultValues: {
      nombre: "",
      email: "",
      rol: "vendedor",
      password: "",
    },
    mode: "onTouched",
  });

  const rolActual = useWatch({ control, name: "rol" });

  function generar() {
    const nueva = generarPasswordTemporal();
    setValue("password", nueva, { shouldValidate: true, shouldDirty: true });
    setMostrarPassword(true);
  }

  async function copiarPassword() {
    const valor = getValues("password");
    if (!valor) return;
    try {
      await navigator.clipboard.writeText(valor);
      toast.success("Contraseña copiada al portapapeles");
    } catch {
      toast.error("No se pudo copiar automáticamente");
    }
  }

  async function onSubmit(values: CrearUsuarioInput) {
    try {
      const res = await fetch("/api/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos del usuario", { description: json.error });
          return;
        }
        if (res.status === 409) {
          setError(
            "email",
            { type: "server", message: json.error ?? "Ya existe un usuario con ese correo" },
            { shouldFocus: true },
          );
          toast.warning("Correo ya registrado", {
            description: json.error ?? "Usa un correo distinto.",
          });
          return;
        }
        toast.error("Usuario no registrado", {
          description: json.error ?? `Error ${res.status} al crear el usuario`,
        });
        return;
      }

      toast.success(json.mensaje ?? "Usuario registrado correctamente", {
        description: `${values.nombre} · ${ETIQUETA_ROL[values.rol]}`,
      });
      if (onGuardado) onGuardado();
      else router.push("/usuarios");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
        <FormSection title="Datos de acceso">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre completo" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input
                id="nombre"
                placeholder="Ej: María Fernanda Rojas"
                aria-invalid={!!errors.nombre}
                {...register("nombre")}
              />
            </Field>
            <Field
              label="Correo electrónico"
              htmlFor="email"
              required
              error={errors.email?.message}
              hint="Será el usuario para iniciar sesión en /login."
            >
              <Input
                id="email"
                type="email"
                autoComplete="off"
                placeholder="Ej: vendedor@unfindetranqui.pe"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
            </Field>
            <div className="md:col-span-2">
              <Field
                label="Contraseña inicial"
                htmlFor="password"
                required
                error={errors.password?.message}
                hint="Mínimo 6 caracteres. Entrégala al usuario para su primer ingreso."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-56 flex-1">
                    <Input
                      id="password"
                      type={mostrarPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Mínimo 6 caracteres"
                      className="pr-10 font-mono"
                      aria-invalid={!!errors.password}
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarPassword((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                      aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    >
                      {mostrarPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <Button variant="secondary" type="button" onClick={generar}>
                    <RefreshCw className="size-4" /> Generar
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => void copiarPassword()}
                    title="Copiar contraseña"
                    aria-label="Copiar contraseña"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              </Field>
            </div>
          </div>
        </FormSection>

        <FormSection title="Rol y permisos">
          <div className="grid gap-4">
            <Field
              label="Rol asignado"
              htmlFor="rol"
              required
              error={errors.rol?.message}
              hint={rolActual ? DESCRIPCION_ROL[rolActual] : undefined}
            >
              <Select id="rol" aria-invalid={!!errors.rol} {...register("rol")}>
                {ROLES_ASIGNABLES.map((rol) => (
                  <option key={rol} value={rol}>
                    {ETIQUETA_ROL[rol]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          {onCancel ? (
            <Button variant="secondary" type="button" onClick={onCancel}>
              Cancelar
            </Button>
          ) : (
            <LinkButton href="/usuarios" variant="secondary">
              Cancelar
            </LinkButton>
          )}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creando…" : "Crear usuario"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function EditarUsuarioForm({
  idUsuario,
  usuario,
  esCuentaPropia,
  onGuardado,
  onCancel,
}: {
  idUsuario: string;
  usuario: DatosUsuarioForm;
  esCuentaPropia: boolean;
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [mostrarPassword, setMostrarPassword] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ActualizarUsuarioFormInput, unknown, ActualizarUsuarioInput>({
    resolver: zodResolver(actualizarUsuarioSchema),
    defaultValues: {
      nombre: usuario.nombre,
      rol: usuario.rol,
      password: "",
    },
    mode: "onTouched",
  });

  const rolActual = useWatch({ control, name: "rol" });
  const rolesDisponibles: RolUsuario[] =
    usuario.rol === "administrador"
      ? ["administrador", ...ROLES_ASIGNABLES]
      : [...ROLES_ASIGNABLES];

  function generar() {
    const nueva = generarPasswordTemporal();
    setValue("password", nueva, { shouldValidate: true, shouldDirty: true });
    setMostrarPassword(true);
  }

  async function onSubmit(values: ActualizarUsuarioInput) {
    const payload: ActualizarUsuarioInput = esCuentaPropia
      ? { ...values, rol: usuario.rol }
      : values;

    try {
      const res = await fetch(`/api/usuarios/${idUsuario}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos del usuario", { description: json.error });
          return;
        }
        toast.error("Usuario no actualizado", {
          description: json.error ?? `Error ${res.status} al actualizar el usuario`,
        });
        return;
      }

      toast.success(json.mensaje ?? "Usuario actualizado correctamente", {
        description: `${payload.nombre} · ${ETIQUETA_ROL[payload.rol]}`,
      });
      if (onGuardado) onGuardado();
      else router.push("/usuarios");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
        <FormSection title="Datos de acceso">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre completo" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input
                id="nombre"
                placeholder="Ej: María Fernanda Rojas"
                aria-invalid={!!errors.nombre}
                {...register("nombre")}
              />
            </Field>
            <Field
              label="Correo electrónico"
              htmlFor="email-lectura"
              hint="El correo de acceso no se modifica desde esta pantalla."
            >
              <Input id="email-lectura" type="email" value={usuario.email} disabled aria-disabled="true" />
            </Field>
            <div className="md:col-span-2">
              <Field
                label="Nueva contraseña (opcional)"
                htmlFor="password"
                error={errors.password?.message}
                hint="Déjalo vacío para conservar la contraseña actual del usuario."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-56 flex-1">
                    <Input
                      id="password"
                      type={mostrarPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Dejar en blanco para no cambiarla"
                      className="pr-10 font-mono"
                      aria-invalid={!!errors.password}
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarPassword((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                      aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    >
                      {mostrarPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <Button variant="secondary" type="button" onClick={generar}>
                    <RefreshCw className="size-4" /> Generar nueva
                  </Button>
                </div>
              </Field>
            </div>
          </div>
        </FormSection>

        <FormSection title="Rol y permisos">
          <Field
            label="Rol asignado"
            htmlFor="rol"
            required
            error={errors.rol?.message}
            hint={
              esCuentaPropia
                ? "No puedes cambiar tu propio rol mientras tienes la sesión activa."
                : rolActual
                  ? DESCRIPCION_ROL[rolActual]
                  : undefined
            }
          >
            <Select
              id="rol"
              disabled={esCuentaPropia}
              aria-disabled={esCuentaPropia}
              aria-invalid={!!errors.rol}
              {...register("rol")}
            >
              {rolesDisponibles.map((rol) => (
                <option key={rol} value={rol}>
                  {ETIQUETA_ROL[rol]}
                </option>
              ))}
            </Select>
          </Field>
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          {onCancel ? (
            <Button variant="secondary" type="button" onClick={onCancel}>
              Cancelar
            </Button>
          ) : (
            <LinkButton href="/usuarios" variant="secondary">
              Cancelar
            </LinkButton>
          )}
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      </form>
    </Card>
  );
}