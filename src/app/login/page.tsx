import type { Metadata } from "next";
import { Wine } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { avisoMotivo } from "@/lib/auth-mensajes";

export const metadata: Metadata = { title: "Ingresar" };

// UT-8: acceso al sistema mediante autenticación
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { motivo } = await searchParams;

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
        <LoginForm aviso={avisoMotivo(motivo)} />
      </div>
    </main>
  );
}
