import type { Metadata } from "next";
import { Toaster } from "sonner";
// Fuentes de la guía de estilos, autoalojadas (funcionan sin internet y en Vercel)
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Un Finde Tranqui · Inventario",
    template: "%s · Un Finde Tranqui",
  },
  description: "Sistema de gestión de inventario de la licorería Un Finde Tranqui",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full" suppressHydrationWarning>
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
