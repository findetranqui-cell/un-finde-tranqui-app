"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck, KeyRound } from "lucide-react";
import {
  LARGO_CODIGO,
  LARGO_CODIGO_MAX,
  recuperarEmailSchema,
  restablecerPasswordSchema,
  type RecuperarEmailFormInput,
  type RecuperarEmailInput,
  type RestablecerPasswordFormInput,
  type RestablecerPasswordInput,
} from "@/modules/auth/auth.schema";
import { restablecerPassword, solicitarRecuperacion } from "@/modules/auth/auth.actions";
import { Field, Input } from "@/shared/ui/field";
import { Button, buttonClass } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/alert";

const ESPERA_REENVIO = 60;

/** "¿Olvidaste tu contraseña?": correo → código + contraseña nueva → listo. */
export function RecuperarForm() {
  const [email, setEmail] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  if (listo) {
    return (
      <div className="space-y-4 text-center">
        <CircleCheck className="mx-auto size-8 text-emerald-600" aria-hidden />
        <p className="text-sm text-navy">Tu contraseña se cambió correctamente.</p>
        <p className="text-xs text-muted">Por seguridad cerramos todas las sesiones abiertas de tu cuenta.</p>
        <Link href="/login" className={buttonClass("primary", "w-full")}>
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  if (email) {
    return <PasoNuevaPassword email={email} onListo={() => setListo(true)} onVolver={() => setEmail(null)} />;
  }
  return <PasoCorreo onEnviado={setEmail} />;
}

// ---------------------------------------------------------------------------
// Paso 1: correo
// ---------------------------------------------------------------------------
function PasoCorreo({ onEnviado }: { onEnviado: (email: string) => void }) {
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RecuperarEmailFormInput, unknown, RecuperarEmailInput>({
    resolver: zodResolver(recuperarEmailSchema),
  });

  async function onSubmit(values: RecuperarEmailInput) {
    setErrorServidor(null);
    const res = await solicitarRecuperacion(values);
    if (!res.ok) {
      setErrorServidor(res.error);
      return;
    }
    onEnviado(res.email);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="flex flex-col items-center gap-2 text-center">
        <KeyRound className="size-6 text-brand" aria-hidden />
        <p className="text-sm text-navy">Escribe el correo de tu cuenta y te enviaremos un código para crear una contraseña nueva.</p>
      </div>

      {errorServidor && <Alert tone="danger">{errorServidor}</Alert>}

      <Field label="Correo electrónico" htmlFor="email" required error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="usuario@gmail.com"
          autoFocus
          aria-invalid={!!errors.email}
          {...register("email")}
        />
      </Field>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Enviando…" : "Enviar código"}
      </Button>

      <p className="text-center">
        <Link href="/login" className="text-xs text-brand hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Paso 2: código + contraseña nueva
// ---------------------------------------------------------------------------
function PasoNuevaPassword({
  email,
  onListo,
  onVolver,
}: {
  email: string;
  onListo: () => void;
  onVolver: () => void;
}) {
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [espera, setEspera] = useState(ESPERA_REENVIO);
  const [reenviando, setReenviando] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RestablecerPasswordFormInput, unknown, RestablecerPasswordInput>({
    resolver: zodResolver(restablecerPasswordSchema),
    defaultValues: { email, codigo: "", password: "", confirmar: "" },
  });

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function onSubmit(values: RestablecerPasswordInput) {
    setErrorServidor(null);
    setAviso(null);
    const res = await restablecerPassword(values);
    if (!res.ok) {
      if (res.campo) setError(res.campo, { type: "server", message: res.error }, { shouldFocus: true });
      else setErrorServidor(res.error);
      return;
    }
    onListo();
  }

  async function onReenviar() {
    setErrorServidor(null);
    setAviso(null);
    setReenviando(true);
    const res = await solicitarRecuperacion({ email });
    setReenviando(false);
    if (!res.ok) {
      setErrorServidor(res.error);
      return;
    }
    setAviso("Te enviamos un código nuevo.");
    setEspera(ESPERA_REENVIO);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="w-full text-center text-sm text-navy">
        <p>Si la cuenta existe, enviamos un código a</p>
        <p className="truncate font-semibold" title={email}>
          {email}
        </p>
        <p className="mt-1 text-xs text-muted">Vence en 10 minutos. Si no lo ves, revisa la carpeta de spam.</p>
      </div>

      {errorServidor && <Alert tone="danger">{errorServidor}</Alert>}
      {aviso && <Alert tone="success">{aviso}</Alert>}

      <input type="hidden" {...register("email")} />

      <Field label="Código de verificación" htmlFor="codigo" required error={errors.codigo?.message}>
        <Input
          id="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={LARGO_CODIGO_MAX}
          placeholder={"0".repeat(LARGO_CODIGO)}
          className="text-center font-mono text-lg tracking-[0.5em]"
          autoFocus
          aria-invalid={!!errors.codigo}
          {...register("codigo")}
        />
      </Field>

      <Field label="Contraseña nueva" htmlFor="password" required error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          aria-invalid={!!errors.password}
          {...register("password")}
        />
      </Field>

      <Field label="Repite la contraseña" htmlFor="confirmar" required error={errors.confirmar?.message}>
        <Input
          id="confirmar"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.confirmar}
          {...register("confirmar")}
        />
      </Field>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Guardando…" : "Cambiar contraseña"}
      </Button>

      <div className="flex items-center justify-between text-xs">
        <button type="button" className="text-brand hover:underline" onClick={onVolver}>
          Usar otro correo
        </button>
        <button
          type="button"
          className="text-brand hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
          disabled={espera > 0 || reenviando}
          onClick={() => void onReenviar()}
        >
          {reenviando ? "Enviando…" : espera > 0 ? `Reenviar código (${espera}s)` : "Reenviar código"}
        </button>
      </div>
    </form>
  );
}
