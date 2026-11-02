"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, type LoginInput } from "@/lib/validations";
import { Field, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/client";
import { MOTIVOS_LOGIN, mensajeErrorLogin } from "@/lib/auth-mensajes";

export function LoginForm({ aviso }: { aviso?: { texto: string; tono: "warning" | "info" } | null }) {
  const router = useRouter();
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(values: LoginInput) {
    setErrorServidor(null);
    if (supabaseConfigurado) {
      // UT-8: autenticación con Supabase Auth
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword(values);
      if (error) {
        setErrorServidor(mensajeErrorLogin(error));
        return;
      }
      // Solo ingresan usuarios con perfil activo y rol habilitado; si no,
      // se cierra la sesión recién creada para no dejarla a medias.
      const { data: habilitado, error: errorPerfil } = await supabase.rpc("es_administrador");
      if (errorPerfil || !habilitado) {
        await supabase.auth.signOut();
        setErrorServidor(MOTIVOS_LOGIN["no-habilitado"]);
        return;
      }
    } else {
      // Modo datos de prueba (sin Supabase configurado)
      await new Promise((r) => setTimeout(r, 400));
      if (!values.email.endsWith("@unfindetranqui.pe")) {
        setErrorServidor("Correo o contraseña incorrectos.");
        return;
      }
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {errorServidor ? <Alert tone="danger">{errorServidor}</Alert> : aviso && <Alert tone={aviso.tono}>{aviso.texto}</Alert>}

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
        {isSubmitting ? "Ingresando…" : "Ingresar al sistema"}
      </Button>

      <p className="text-center text-xs text-muted">
        ¿Olvidaste tu contraseña? Pide al administrador que la restablezca.
      </p>
    </form>
  );
}
