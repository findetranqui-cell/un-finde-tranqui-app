"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, type LoginInput } from "@/modules/auth/auth.schema";
import { esRolValido, rutaInicialParaRol } from "@/modules/auth/permisos";
import { Field, Input } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/alert";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(values: LoginInput) {
    setErrorServidor(null);
    let destino = "/";

    if (supabaseConfigurado) {
      // UT-8: autenticación con Supabase Auth
      const supabase = createClient();
      const { data: authData, error } = await supabase.auth.signInWithPassword(values);
      if (error) {
        setErrorServidor(
          error.message === "Invalid login credentials"
            ? "Correo o contraseña incorrectos."
            : error.message,
        );
        return;
      }

      if (authData.user) {
        const { data: perfil, error: errPerfil } = await supabase
          .from("usuario")
          .select("rol")
          .eq("id_usuario", authData.user.id)
          .eq("estado", "activo")
          .maybeSingle();

        if (errPerfil || !perfil || !esRolValido(perfil.rol)) {
          await supabase.auth.signOut();
          setErrorServidor(
            errPerfil
              ? "No se pudo verificar tu perfil de acceso. Intenta nuevamente."
              : "Tu cuenta está inactiva o no tiene un rol asignado.",
          );
          return;
        }

        destino = rutaInicialParaRol(perfil.rol);
      }
    } else {
      // Modo datos de prueba (sin Supabase configurado)
      await new Promise((r) => setTimeout(r, 400));
      if (!values.email.endsWith("@unfindetranqui.pe")) {
        setErrorServidor("Correo o contraseña incorrectos.");
        return;
      }
    }

    router.replace(destino);
    router.refresh();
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
        {isSubmitting ? "Ingresando…" : "Ingresar al sistema"}
      </Button>

      <p className="text-center">
        <button type="button" className="text-xs text-brand hover:underline">
          ¿Olvidaste tu contraseña?
        </button>
      </p>
    </form>
  );
}