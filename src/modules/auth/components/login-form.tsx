"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import {
  codigoSchema,
  LARGO_CODIGO,
  LARGO_CODIGO_MAX,
  loginSchema,
  type CodigoInput,
  type LoginFormInput,
  type LoginInput,
} from "@/modules/auth/auth.schema";
import {
  cancelarVerificacion,
  iniciarSesion,
  reenviarCodigo,
  verificarCodigo,
} from "@/modules/auth/auth.actions";
import { Field, Input } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/alert";

/** Segundos de espera antes de poder pedir otro código (Supabase limita a 1 por minuto). */
const ESPERA_REENVIO = 60;

export function LoginForm() {
  const [emailVerificando, setEmailVerificando] = useState<string | null>(null);

  if (emailVerificando) {
    return <PasoCodigo email={emailVerificando} onVolver={() => setEmailVerificando(null)} />;
  }
  return <PasoCredenciales onCodigoEnviado={setEmailVerificando} />;
}

// ---------------------------------------------------------------------------
// Paso 1: correo y contraseña
// ---------------------------------------------------------------------------
function PasoCredenciales({ onCodigoEnviado }: { onCodigoEnviado: (email: string) => void }) {
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormInput, unknown, LoginInput>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(values: LoginInput) {
    setErrorServidor(null);
    const res = await iniciarSesion(values);
    if (!res.ok) {
      setErrorServidor(res.error);
      return;
    }
    if (res.paso === "codigo") onCodigoEnviado(res.email);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {errorServidor && <Alert tone="danger">{errorServidor}</Alert>}

      <Field label="Correo electrónico" htmlFor="email" required error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="usuario@unfindetranqui.pe"
          aria-invalid={!!errors.email}
          {...register("email")}
        />
      </Field>

      <Field label="Contraseña" htmlFor="password" required error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          aria-invalid={!!errors.password}
          {...register("password")}
        />
      </Field>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Verificando…" : "Continuar"}
      </Button>

      <p className="text-center">
        <Link href="/recuperar" className="text-xs text-brand hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Paso 2: código enviado al correo
// ---------------------------------------------------------------------------
function PasoCodigo({ email, onVolver }: { email: string; onVolver: () => void }) {
  const router = useRouter();
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [espera, setEspera] = useState(ESPERA_REENVIO);
  const [reenviando, setReenviando] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CodigoInput>({ resolver: zodResolver(codigoSchema) });

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function onSubmit(values: CodigoInput) {
    setErrorServidor(null);
    setAviso(null);
    const res = await verificarCodigo(values);
    if (!res.ok) {
      setErrorServidor(res.error);
      return;
    }
    if (res.paso === "listo") {
      router.replace(res.destino);
      router.refresh();
    }
  }

  async function onReenviar() {
    setErrorServidor(null);
    setAviso(null);
    setReenviando(true);
    const res = await reenviarCodigo();
    setReenviando(false);
    if (!res.ok) {
      setErrorServidor(res.error);
      return;
    }
    setAviso("Te enviamos un código nuevo.");
    setEspera(ESPERA_REENVIO);
  }

  async function onUsarOtraCuenta() {
    await cancelarVerificacion();
    onVolver();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="flex flex-col items-center gap-2 text-center">
        <MailCheck className="size-6 text-brand" aria-hidden />
        <div className="w-full text-sm text-navy">
          <p>Enviamos un código a</p>
          <p className="truncate font-semibold" title={email}>
            {email}
          </p>
        </div>
        <p className="text-xs text-muted">Vence en 10 minutos. Si no lo ves, revisa la carpeta de spam.</p>
      </div>

      {errorServidor && <Alert tone="danger">{errorServidor}</Alert>}
      {aviso && <Alert tone="success">{aviso}</Alert>}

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

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Verificando…" : "Ingresar al sistema"}
      </Button>

      <div className="flex items-center justify-between text-xs">
        <button type="button" className="text-brand hover:underline" onClick={() => void onUsarOtraCuenta()}>
          Usar otra cuenta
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
