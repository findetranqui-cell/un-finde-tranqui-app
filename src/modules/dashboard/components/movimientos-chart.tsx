"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, LineChart as LineIcon } from "lucide-react";
import { cn } from "@/shared/utils";

type Dia = { fecha: string; dia: string; entradas: number; salidas: number; mermas: number };
type Tipo = "barras" | "lineas";

// Paleta validada (contraste y daltonismo). No usa los colores de estado
// (warning/danger) para no confundir una serie con una alerta.
const SERIES = [
  { key: "entradas", nombre: "Entradas", color: "#2563eb" },
  { key: "salidas", nombre: "Salidas", color: "#ea580c" },
  { key: "mermas", nombre: "Mermas", color: "#9333ea" },
] as const;

const RANGOS = [7, 14, 30] as const;

const eje = { tickLine: false, axisLine: false, fontSize: 12, stroke: "#64748b" } as const;

function Segmentado<T extends string | number>({
  opciones,
  valor,
  onChange,
  etiqueta,
}: {
  opciones: { valor: T; texto: React.ReactNode; titulo: string }[];
  valor: T;
  onChange: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex rounded-[6px] border border-border bg-white p-0.5">
      {opciones.map((o) => (
        <button
          key={String(o.valor)}
          type="button"
          title={o.titulo}
          aria-pressed={valor === o.valor}
          onClick={() => onChange(o.valor)}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors",
            valor === o.valor ? "bg-brand text-white" : "text-slate-600 hover:bg-slate-100",
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/** Movimientos de inventario por día, en unidades. */
export function MovimientosChart({ data }: { data: Dia[] }) {
  const [tipo, setTipo] = useState<Tipo>("barras");
  const [rango, setRango] = useState<(typeof RANGOS)[number]>(14);

  const visibles = useMemo(() => data.slice(-rango), [data, rango]);
  const totales = useMemo(
    () =>
      Object.fromEntries(SERIES.map((s) => [s.key, visibles.reduce((acc, d) => acc + d[s.key], 0)])) as Record<
        (typeof SERIES)[number]["key"],
        number
      >,
    [visibles],
  );
  const sinDatos = SERIES.every((s) => totales[s.key] === 0);

  const tooltip = (
    <Tooltip
      cursor={tipo === "barras" ? { fill: "#eff6ff" } : { stroke: "#94a3b8", strokeDasharray: "3 3" }}
      contentStyle={{ borderRadius: 8, borderColor: "#e2e5ea", fontSize: 13 }}
      labelFormatter={(l) => `Día ${l}`}
      formatter={(v, nombre) => [`${v} u`, nombre]}
    />
  );
  const comunes = (
    <>
      <CartesianGrid vertical={false} stroke="#e2e5ea" />
      <XAxis dataKey="dia" {...eje} interval="preserveStartEnd" minTickGap={12} />
      <YAxis allowDecimals={false} {...eje} width={36} />
      {tooltip}
    </>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Leyenda + totales del periodo: el color acompaña, el número va en tinta normal */}
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {SERIES.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
              <dt className="text-muted">{s.nombre}</dt>
              <dd className="font-mono font-semibold text-slate-900">{totales[s.key]} u</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          <Segmentado
            etiqueta="Periodo"
            valor={rango}
            onChange={setRango}
            opciones={RANGOS.map((r) => ({ valor: r, texto: `${r} d`, titulo: `Últimos ${r} días` }))}
          />
          <Segmentado
            etiqueta="Tipo de gráfico"
            valor={tipo}
            onChange={setTipo}
            opciones={[
              { valor: "barras", texto: <BarChart3 className="size-4" />, titulo: "Gráfico de barras" },
              { valor: "lineas", texto: <LineIcon className="size-4" />, titulo: "Gráfico de líneas" },
            ]}
          />
        </div>
      </div>

      <div className="relative h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {tipo === "barras" ? (
            <BarChart data={visibles} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={2} barCategoryGap="20%">
              {comunes}
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.nombre} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
              ))}
            </BarChart>
          ) : (
            <LineChart data={visibles} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              {comunes}
              {SERIES.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.nombre}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={rango <= 14 ? { r: 3, strokeWidth: 2, fill: "#fff" } : false}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
        {sinDatos && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center pb-10 text-sm text-muted">
            Sin movimientos en los últimos {rango} días
          </p>
        )}
      </div>
    </div>
  );
}
