import type { Metadata } from "next";
import { Wine } from "lucide-react";
import { LoginForm } from "@/modules/auth/components/login-form";
import { Alert } from "@/shared/ui/alert";

export const metadata: Metadata = { title: "Ingresar" };

const MENSAJES_ERROR: Record<string, string> = {
  cuenta_inactiva:
    "Tu cuenta está inactiva o no tiene un perfil asignado en el sistema. Contacta al administrador.",
  sin_acceso:
    "No se pudo verificar tu perfil de acceso. Intenta ingresar nuevamente.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const errorKey = typeof sp.error === "string" ? sp.error : "";
  const errorMensaje = MENSAJES_ERROR[errorKey] ?? null;

  return (
    <main className="grid min-h-screen place-items-center bg-surface px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-white p-8 shadow-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 grid size-14 place-items-center rounded-full bg-navy text-white">
            <Wine className="size-6" aria-hidden />
          </span>
          <h1 className="text-lg font-bold text-navy">Un Finde Tranqui</h1>
          <p className="text-xs text-muted">Sistema de Gestión de Inventario</p>
        </div>
        {errorMensaje && (
          <div className="mb-4">
            <Alert tone="danger">{errorMensaje}</Alert>
          </div>
        )}
        <LoginForm />
      </div>
    </main>
  );
}