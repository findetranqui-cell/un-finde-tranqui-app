"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ReactNode } from "react";
import { CalendarDays, FileSearch, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { ProductoAutocomplete, type ProductoAjuste } from "@/components/inventario/producto-autocomplete";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";

function hoyLima() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }); }

export function KardexFiltros({ productos, productoInicial, desdeInicial = "", hastaInicial = "", exportAction }: { productos: ProductoAjuste[]; productoInicial?: ProductoAjuste; desdeInicial?: string; hastaInicial?: string; exportAction?: ReactNode }) {
  const router = useRouter();
  const [producto, setProducto] = useState<ProductoAjuste | undefined>(productoInicial);
  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);
  const [pendiente, startTransition] = useTransition();
  const errorFechas = desde && hasta && desde > hasta;
  function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!producto) { toast.warning("Selecciona un producto", { description: "El Kardex se consulta para un producto a la vez." }); return; }
    if (errorFechas) { toast.warning("Revisa el periodo", { description: "La fecha Hasta no puede ser anterior a Desde." }); return; }
    const params = new URLSearchParams({ producto: String(producto.id_producto) });
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    startTransition(() => router.push(`/movimientos?${params.toString()}`));
  }
  function limpiar() { setProducto(undefined); setDesde(""); setHasta(""); startTransition(() => router.push("/movimientos")); }
  return (
    <Card>
      <CardHeader title="Consultar Kardex" icon={<FileSearch className="size-4 text-brand" />} action={exportAction} />
      <form onSubmit={buscar} className="space-y-4 p-5" noValidate>
        <Field label="Producto" htmlFor="kardex-producto" required hint="Busca y selecciona el producto que quieres auditar.">
          {producto ? <div className="flex min-h-9 items-center justify-between gap-3 rounded-md border border-brand/30 bg-brand-tint px-3 text-sm"><span className="truncate font-medium text-navy">{producto.nombre} · {producto.capacidad}</span><button type="button" onClick={() => setProducto(undefined)} className="shrink-0 rounded p-1 text-muted hover:bg-white hover:text-navy" aria-label="Cambiar producto"><X className="size-4" /></button></div> : <ProductoAutocomplete productos={productos} idsYaAgregados={[]} onSeleccionar={setProducto} />}
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Desde" htmlFor="kardex-desde" hint="Opcional: deja vacío para consultar todo el historial."><div className="relative"><CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input id="kardex-desde" type="date" className="pl-9 font-mono" max={hasta || hoyLima()} value={desde} onChange={(e) => setDesde(e.target.value)} /></div></Field>
          <Field label="Hasta" htmlFor="kardex-hasta" error={errorFechas ? "Debe ser igual o posterior a Desde" : undefined}><div className="relative"><CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input id="kardex-hasta" type="date" className="pl-9 font-mono" min={desde || undefined} max={hoyLima()} aria-invalid={errorFechas || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} /></div></Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={limpiar} disabled={pendiente}><RotateCcw className="size-4" /> Limpiar</Button><Button type="submit" disabled={pendiente || !producto}><FileSearch className="size-4" /> {pendiente ? "Consultando…" : "Consultar Kardex"}</Button></div>
      </form>
    </Card>
  );
}
