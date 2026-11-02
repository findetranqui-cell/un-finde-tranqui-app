"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FileSearch, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Field, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

type Opcion = { id_producto: number; nombre: string; capacidad: string; estado: string };
type Valores = { producto: string; tipo: string; desde: string; hasta: string };

const VACIO: Valores = { producto: "", tipo: "", desde: "", hasta: "" };
const RUTA = "/reportes/movimientos";

/** Hoy en Lima como YYYY-MM-DD (para el max de los <input type="date">). */
function hoyLima() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

/** Criterio 2: filtros por producto, tipo de movimiento y periodo de fechas. */
export function FiltrosMovimientos({ productos, inicial }: { productos: Opcion[]; inicial: Partial<Valores> }) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [v, setV] = useState<Valores>({ ...VACIO, ...inicial });
  const hoy = hoyLima();

  const errorFechas = v.desde && v.hasta && v.desde > v.hasta ? "Debe ser igual o posterior a «Desde»" : undefined;

  function ir(valores: Valores) {
    const qs = new URLSearchParams(Object.entries(valores).filter(([, x]) => x !== ""));
    startTransition(() => router.push(qs.size ? `${RUTA}?${qs}` : RUTA));
  }

  function generar(e: React.FormEvent) {
    e.preventDefault();
    if (errorFechas) {
      toast.warning("Revisa el periodo de fechas", { description: "La fecha «Hasta» es anterior a «Desde»." });
      return;
    }
    ir(v);
  }

  function limpiar() {
    setV(VACIO);
    ir(VACIO);
  }

  const set = (k: keyof Valores) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((prev) => ({ ...prev, [k]: e.target.value }));

  return (
    <form onSubmit={generar} noValidate className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto]">
      <Field label="Producto" htmlFor="f-producto">
        <Select id="f-producto" value={v.producto} onChange={set("producto")}>
          <option value="">Todos los productos</option>
          {productos.map((p) => (
            <option key={p.id_producto} value={p.id_producto}>
              {p.nombre} {p.capacidad}
              {p.estado === "inactivo" ? " (inactivo)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tipo de movimiento" htmlFor="f-tipo">
        <Select id="f-tipo" value={v.tipo} onChange={set("tipo")}>
          <option value="">Entradas y salidas</option>
          <option value="entrada">Solo entradas</option>
          <option value="salida">Solo salidas</option>
        </Select>
      </Field>
      <Field label="Desde" htmlFor="f-desde">
        <Input id="f-desde" type="date" max={v.hasta || hoy} className="font-mono" value={v.desde} onChange={set("desde")} />
      </Field>
      <Field label="Hasta" htmlFor="f-hasta" error={errorFechas}>
        <Input
          id="f-hasta"
          type="date"
          min={v.desde || undefined}
          max={hoy}
          className="font-mono"
          aria-invalid={!!errorFechas}
          value={v.hasta}
          onChange={set("hasta")}
        />
      </Field>
      <div className="flex items-end gap-2 md:col-span-2 xl:col-span-1">
        <Button type="submit" disabled={pendiente} className="flex-1 xl:flex-none">
          <FileSearch className="size-4" /> {pendiente ? "Generando…" : "Generar reporte"}
        </Button>
        <Button variant="secondary" onClick={limpiar} disabled={pendiente} title="Quitar filtros" aria-label="Quitar filtros">
          <RotateCcw className="size-4" />
        </Button>
      </div>
    </form>
  );
}
