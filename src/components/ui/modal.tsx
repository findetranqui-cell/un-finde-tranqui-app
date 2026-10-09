"use client";

import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Modal reutilizable con:
 *   * cierre por Esc y click-outside,
 *   * bloqueo del scroll del body mientras está abierto,
 *   * cabecera fija, cuerpo con scroll y pie con acciones.
 *
 * `text-left whitespace-normal` resetean la herencia de estilos de texto.
 * Es intencional: si el Modal se renderiza dentro de un contenedor con
 * `text-center` o `whitespace-nowrap` (por ejemplo, una celda de tabla),
 * los párrafos internos no deben heredar esos estilos. Sin este reset,
 * el texto del modal se rompe visualmente.
 */
export function Modal({
  titulo,
  onClose,
  children,
  footer,
  maxAncho = "max-w-lg",
}: {
  titulo: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxAncho?: string;
}) {
  const id = useId();
  const tituloId = `${id}-titulo`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4 text-left whitespace-normal"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={`w-full ${maxAncho} overflow-hidden rounded-lg bg-white shadow-xl`}>
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id={tituloId} className="text-base font-semibold text-navy">{titulo}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted hover:bg-slate-100 hover:text-navy"
            aria-label="Cerrar"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 text-sm">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-border bg-slate-50 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
