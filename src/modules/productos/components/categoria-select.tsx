"use client";

import { forwardRef, useEffect, useState } from "react";
import type { Categoria } from "@/modules/categorias/categorias.types";
import { Select } from "@/shared/ui/field";

/**
 * UT-65: selector de categoría que consume GET /api/categorias.
 *
 * Arranca con las categorías renderizadas en el servidor (initialCategorias)
 * para evitar el parpadeo en el primer render, y las refresca desde el
 * endpoint al montar. Si la petición falla o se aborta, se conservan las
 * iniciales para no dejar al usuario sin opciones.
 */
export const CategoriaSelect = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { initialCategorias: Categoria[] }
>(function CategoriaSelect({ initialCategorias, ...props }, ref) {
  const [categorias, setCategorias] = useState<Categoria[]>(() =>
    initialCategorias.filter((c) => c.estado === "activo"),
  );

  useEffect(() => {
    const ctrl = new AbortController();

    (async () => {
      try {
        const res = await fetch("/api/categorias?estado=activo", { signal: ctrl.signal });
        if (!res.ok) return; // conserva lo que vino del servidor
        const json: { data?: Categoria[] } = await res.json();
        if (Array.isArray(json.data)) setCategorias(json.data);
      } catch {
        // red caída o petición abortada: se conservan las categorías iniciales
      }
    })();

    return () => ctrl.abort();
  }, []);

  return (
    <Select ref={ref} {...props}>
      <option value={0}>Selecciona una categoría…</option>
      {categorias.map((c) => (
        <option key={c.id_categoria} value={c.id_categoria}>
          {c.nombre}
        </option>
      ))}
    </Select>
  );
});
