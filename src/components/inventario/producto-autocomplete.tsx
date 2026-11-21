"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Input } from "@/components/ui/field";
import { cn, formatNumber } from "@/lib/utils";

/**
 * Producto enriquecido para el ajuste especial (UT-35):
 *   `stock_teorico`   = `producto.stock_actual`.
 *   `costo_unitario`  = promedio de `producto_proveedor.precio_compra` de
 *                       todos los proveedores del producto. Es `null` cuando
 *                       no tiene proveedores asociados (la UI lo muestra como
 *                       "Sin costo"; la BD no admite precio 0).
 *   `proveedores_count` = cuántos proveedores aportaron al promedio.
 *
 * Se construye en la página (Server Component) combinando
 * `getProductoOpciones()` con `getCostosPromedio()`.
 */
export interface ProductoAjuste {
  id_producto: number;
  nombre: string;
  capacidad: string;
  stock_teorico: number;
  costo_unitario: number | null;
  proveedores_count: number;
}

/**
 * Autocomplete controlado para agregar productos al ajuste.
 *
 * Comportamiento:
 *   - Al escribir, filtra por nombre/capacidad (case-insensitive, 8 resultados).
 *   - Los productos ya presentes en la grilla aparecen deshabilitados con
 *     sufijo "ya agregado" (evita duplicados sin bloquear la búsqueda).
 *   - Teclado: ↑ ↓ para navegar, Enter para elegir, Esc para cerrar.
 *   - Click fuera → cierra la lista.
 */
export function ProductoAutocomplete({
  productos,
  idsYaAgregados,
  onSeleccionar,
  disabled,
}: {
  productos: ProductoAjuste[];
  idsYaAgregados: number[];
  onSeleccionar: (producto: ProductoAjuste) => void;
  disabled?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(0);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const yaAgregados = useMemo(() => new Set(idsYaAgregados), [idsYaAgregados]);

  const coincidencias = useMemo(() => {
    const q = texto.trim().toLowerCase();
    const filtrados = q
      ? productos.filter(
          (p) =>
            p.nombre.toLowerCase().includes(q) ||
            p.capacidad.toLowerCase().includes(q),
        )
      : productos;
    return filtrados.slice(0, 8);
  }, [texto, productos]);

  useEffect(() => setResaltado(0), [texto]);

  useEffect(() => {
    if (!abierto) return;
    function onDocClick(e: MouseEvent) {
      if (contenedorRef.current?.contains(e.target as Node)) return;
      setAbierto(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [abierto]);

  function elegir(p: ProductoAjuste) {
    if (yaAgregados.has(p.id_producto)) return;
    onSeleccionar(p);
    setTexto("");
    setAbierto(false);
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!abierto && (e.key === "ArrowDown" || e.key === "Enter")) {
      setAbierto(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setResaltado((i) => Math.min(i + 1, coincidencias.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const p = coincidencias[resaltado];
      if (p) elegir(p);
    } else if (e.key === "Escape") {
      setAbierto(false);
    }
  }

  return (
    <div ref={contenedorRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input
          ref={inputRef}
          type="text"
          placeholder="Escribe el nombre del producto y selecciónalo de la lista…"
          className="pl-9"
          value={texto}
          disabled={disabled}
          onChange={(e) => {
            setTexto(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={abierto}
          aria-controls="producto-autocomplete-list"
        />
      </div>

      {abierto && (
        <ul
          id="producto-autocomplete-list"
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-white shadow-lg"
        >
          {coincidencias.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted">
              {texto.trim()
                ? `No se encontró "${texto.trim()}"`
                : "No hay productos disponibles para agregar"}
            </li>
          )}
          {coincidencias.map((p, i) => {
            const yaAgregado = yaAgregados.has(p.id_producto);
            return (
              <li
                key={p.id_producto}
                role="option"
                aria-selected={i === resaltado}
                aria-disabled={yaAgregado}
                onMouseEnter={() => setResaltado(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (!yaAgregado) elegir(p);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm",
                  i === resaltado && !yaAgregado && "bg-brand-tint",
                  yaAgregado && "cursor-not-allowed opacity-50",
                )}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">
                    {p.nombre}{" "}
                    <span className="text-muted">· {p.capacidad}</span>
                  </p>
                  <p className="text-xs text-muted">
                    Stock: {formatNumber(p.stock_teorico)}
                    {yaAgregado ? " · ya agregado" : ""}
                  </p>
                </div>
                {!yaAgregado && (
                  <Plus className="size-4 shrink-0 text-brand" aria-hidden />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}