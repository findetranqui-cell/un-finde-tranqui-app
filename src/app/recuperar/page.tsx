import type { Metadata } from "next";
import { Wine } from "lucide-react";
import { RecuperarForm } from "@/modules/auth/components/recuperar-form";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function RecuperarPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-surface px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-white p-8 shadow-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 grid size-14 place-items-center rounded-full bg-navy text-white">
            <Wine className="size-6" aria-hidden />
          </span>
          <h1 className="text-lg font-bold text-navy">Recuperar contraseña</h1>
          <p className="text-xs text-muted">Un Finde Tranqui · Sistema de Gestión de Inventario</p>
        </div>
        <RecuperarForm />
      </div>
    </main>
  );
}
