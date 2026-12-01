"use client";

import type { SugerenciaCompra } from "@/modules/compras-sugeridas/compras-sugeridas.types";
import { cn, formatSoles, nivelStock } from "@/shared/utils";
import { Input } from "@/shared/ui/field";

/**
 * Fila editable del preview de sugerencias.
 *
 * Muestra el producto, cuánto se vendió en el periodo, su stock y mínimo, y
 * dos inputs para que el usuario ajuste la cantidad y el precio de compra.
 * El importe de la fila se calcula en vivo; el resumen inferior suma solo las
 * filas marcadas, por lo que aquí también ocultamos el importe cuando la fila
 * no está seleccionada.
 *
 * Si la fila no está seleccionada, los inputs quedan deshabilitados pero
 * conservan los valores por si el usuario vuelve a marcarla.
 */
export function FilaSugerencia({
  fila,
  seleccionada,
  cantidad,
  precio,
  onToggle,
  onCantidad,
  onPrecio,
}: {
  fila: SugerenciaCompra;
  seleccionada: boolean;
  cantidad: number;
  precio: number;
  onToggle: () => void;
  onCantidad: (valor: number) => void;
  onPrecio: (valor: number) => void;
}) {
  const nivel = nivelStock(fila.stock_actual, fila.stock_minimo);
  const importe = (Number(cantidad) || 0) * (Number(precio) || 0);

  return (
    <tr className={cn("transition-colors", seleccionada && "bg-brand-tint/40")}>
      <td className="w-12 px-4 py-3 text-center align-middle">
        <input
          type="checkbox"
          checked={seleccionada}
          onChange={onToggle}
          className="size-4 cursor-pointer rounded border-border text-brand focus:ring-2 focus:ring-brand-hover/40"
          aria-label={`Seleccionar ${fila.nombre}`}
        />
      </td>

      <td className="px-4 py-3 font-medium text-slate-900">
        {fila.nombre}
        <span className="ml-1 text-muted">· {fila.capacidad}</span>
      </td>

      <td className="px-4 py-3 text-right font-mono">{fila.cantidad_vendida}</td>

      <td
        className={cn(
          "px-4 py-3 text-right font-mono",
          nivel === "critico" && "font-semibold text-danger",
          nivel === "bajo" && "font-semibold text-warning",
        )}
        title={nivel === "critico" ? "Stock crítico" : nivel === "bajo" ? "Stock bajo" : undefined}
      >
        {fila.stock_actual}
      </td>

      <td className="px-4 py-3 text-right font-mono text-muted">{fila.stock_minimo}</td>

      <td className="px-4 py-3 text-right">
        <Input
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          value={Number.isFinite(cantidad) ? cantidad : ""}
          onChange={(e) => {
            const v = e.target.value === "" ? 0 : Number(e.target.value);
            onCantidad(Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0);
          }}
          disabled={!seleccionada}
          className="w-24 text-right font-mono"
          aria-label={`Cantidad a comprar de ${fila.nombre}`}
        />
      </td>

      <td className="px-4 py-3 text-right">
        <Input
          type="number"
          min={0.01}
          step={0.01}
          inputMode="decimal"
          value={Number.isFinite(precio) ? precio : ""}
          onChange={(e) => {
            const v = e.target.value === "" ? 0 : Number(e.target.value);
            onPrecio(Number.isFinite(v) ? Math.max(0, v) : 0);
          }}
          disabled={!seleccionada}
          className="w-28 text-right font-mono"
          aria-label={`Precio de compra de ${fila.nombre}`}
        />
      </td>

      <td className="px-4 py-3 text-right font-mono font-semibold">
        {seleccionada ? formatSoles(importe) : <span className="font-normal text-muted">—</span>}
      </td>
    </tr>
  );
}
