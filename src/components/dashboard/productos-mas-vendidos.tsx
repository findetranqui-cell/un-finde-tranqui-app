"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw, ShoppingCart, TrendingUp } from "lucide-react";
import type { ProductoMasVendido } from "@/lib/types";
import { cn, formatNumber, formatSoles, nivelStock } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";

/**
 * Card "Productos más vendidos" del dashboard (UT-247).
 *
 * Dos acciones:
 *   1) Rango de fechas editable (default: últimos 30 días). Al cambiarlo se
 *      reconsulta el endpoint y se refresca el ranking.
 *   2) Botón "Generar compra sugerida" que abre el generador con el mismo
 *      rango de fechas ya aplicado, para que el admin no tenga que
 *      reintroducirlo.
 *
 * El ranking muestra el top 10 con columna de stock y una pill de nivel
 * (crítico/bajo/ok). La intención es que los productos que necesitan
 * reposición destaquen visualmente sin ocultar el resto del ranking.
 */
export function ProductosMasVendidos() {
  const hoy = useMemo(() => new Date().toLocaleDateString("en-CA"), []);
  const hace30 = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toLocaleDateString("en-CA");
  }, []);

  const [desde, setDesde] = useState(hace30);
  const [hasta, setHasta] = useState(hoy);
  const [filas, setFilas] = useState<ProductoMasVendido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);

  const rangoInvalido = Boolean(desde && hasta && (desde > hasta || hasta > hoy));

  useEffect(() => {
    if (rangoInvalido) return;

    const ctrl = new AbortController();
    setCargando(true);
    setError(null);

    (async () => {
      try {
        const params = new URLSearchParams({ desde, hasta, limite: "10" });
        const res = await fetch(`/api/dashboard/productos-mas-vendidos?${params}`, {
          signal: ctrl.signal,
        });
        const json: { data?: ProductoMasVendido[]; error?: string } = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudieron cargar los más vendidos");
        setFilas(Array.isArray(json.data) ? json.data : []);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setCargando(false);
      }
    })();

    return () => ctrl.abort();
  }, [desde, hasta, rangoInvalido, recarga]);

  const hayBajoMinimo = filas.some(
    (f) => nivelStock(f.stock_actual, f.stock_minimo) !== "ok",
  );

  return (
    <Card>
      <CardHeader
        title="Productos más vendidos"
        icon={<TrendingUp className="size-4" />}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="mas-vendidos-desde" className="sr-only">
              Fecha desde
            </label>
            <Input
              id="mas-vendidos-desde"
              type="date"
              value={desde}
              max={hasta || hoy}
              onChange={(e) => setDesde(e.target.value)}
              className="h-8 w-auto font-mono text-xs"
            />
            <label htmlFor="mas-vendidos-hasta" className="sr-only">
              Fecha hasta
            </label>
            <Input
              id="mas-vendidos-hasta"
              type="date"
              value={hasta}
              max={hoy}
              onChange={(e) => setHasta(e.target.value)}
              className="h-8 w-auto font-mono text-xs"
            />
            <Button
              variant="secondary"
              className="h-8 px-3"
              onClick={() => setRecarga((n) => n + 1)}
              aria-label="Actualizar ranking"
              title="Actualizar"
            >
              <RefreshCw className={cn("size-3.5", cargando && "animate-spin")} />
            </Button>
          </div>
        }
      />

      {rangoInvalido && (
        <p className="px-5 py-4 text-sm text-danger">
          {desde > hasta
            ? 'La fecha "desde" no puede ser mayor que la fecha "hasta".'
            : 'La fecha "hasta" no puede ser futura.'}
        </p>
      )}

      {error && !rangoInvalido && (
        <p className="px-5 py-4 text-sm text-danger">{error}</p>
      )}

      {!error && !rangoInvalido && filas.length === 0 && !cargando && (
        <p className="px-5 py-6 text-sm text-muted">
          No hay ventas registradas en el periodo seleccionado.
        </p>
      )}

      {!error && !rangoInvalido && filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3 font-medium uppercase">#</th>
                <th className="px-5 py-3 font-medium uppercase">Producto</th>
                <th className="px-5 py-3 text-right font-medium uppercase">Vendidos</th>
                <th className="px-5 py-3 text-right font-medium uppercase">Stock</th>
                <th className="px-5 py-3 text-right font-medium uppercase">Mínimo</th>
                <th className="px-5 py-3 font-medium uppercase">Estado</th>
                <th className="px-5 py-3 text-right font-medium uppercase">P. venta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filas.map((f, i) => {
                const nivel = nivelStock(f.stock_actual, f.stock_minimo);
                return (
                  <tr
                    key={f.id_producto}
                    className={cn(
                      "hover:bg-slate-50",
                      nivel === "critico" && "bg-red-50/40",
                      nivel === "bajo" && "bg-amber-50/40",
                    )}
                  >
                    <td className="px-5 py-3 font-mono text-muted">{i + 1}</td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{f.nombre}</p>
                      <p className="text-xs text-muted">
                        {f.marca} · {f.capacidad}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold">
                      {formatNumber(f.cantidad_vendida)}
                    </td>
                    <td
                      className={cn(
                        "px-5 py-3 text-right font-mono",
                        nivel === "critico" && "font-semibold text-danger",
                        nivel === "bajo" && "font-semibold text-warning",
                      )}
                    >
                      {f.stock_actual}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-muted">
                      {f.stock_minimo}
                    </td>
                    <td className="px-5 py-3">
                      {nivel === "critico" && <StatusPill tone="danger">Crítico</StatusPill>}
                      {nivel === "bajo" && <StatusPill tone="warning">Stock bajo</StatusPill>}
                      {nivel === "ok" && <StatusPill tone="success">Disponible</StatusPill>}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">{formatSoles(f.precio_venta)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px]">
        <p className="text-muted">
          {hayBajoMinimo
            ? "Hay productos del top con stock en o por debajo del mínimo."
            : "Todos los productos del top tienen stock por encima del mínimo."}
        </p>
        <LinkButton
          href={`/compras-sugeridas/nueva?desde=${desde}&hasta=${hasta}`}
          variant="primary"
          className="h-8"
        >
          <ShoppingCart className="size-3.5" /> Generar compra sugerida
        </LinkButton>
      </div>
    </Card>
  );
}
