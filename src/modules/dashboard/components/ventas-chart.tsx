"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatSoles } from "@/shared/utils";
import type { PuntoVentas } from "@/modules/dashboard/panel";

const COLOR_VENTAS = "#1e40af";
const COLOR_GANANCIA = "#059669";

function TooltipVentas({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: PuntoVentas }[];
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-white px-3 py-2 text-[13px] shadow-sm">
      <p className="mb-1 font-medium text-navy">{p.dia}</p>
      <p style={{ color: COLOR_VENTAS }}>Ventas: <span className="font-mono">{formatSoles(p.ventas)}</span></p>
      <p style={{ color: COLOR_GANANCIA }}>Ganancia: <span className="font-mono">{formatSoles(p.ganancia)}</span></p>
      <p className="text-muted">{p.pedidos} {p.pedidos === 1 ? "pedido" : "pedidos"}</p>
    </div>
  );
}

/** Ventas y ganancia diarias en soles: líneas con un punto por día. */
export function VentasChart({ data }: { data: PuntoVentas[] }) {
  const muchosDias = data.length > 14;
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e5ea" />
          <XAxis
            dataKey="dia"
            tickLine={false}
            axisLine={false}
            fontSize={12}
            stroke="#64748b"
            interval={muchosDias ? 2 : 0}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            stroke="#64748b"
            width={64}
            tickFormatter={(v: number) => `S/ ${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
          />
          <Tooltip content={<TooltipVentas />} cursor={{ stroke: "#cbd5e1", strokeDasharray: "4 4" }} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Line
            type="monotone"
            dataKey="ventas"
            name="Ventas"
            stroke={COLOR_VENTAS}
            strokeWidth={2.5}
            dot={{ r: muchosDias ? 3 : 4, fill: "#fff", strokeWidth: 2 }}
            activeDot={{ r: 6 }}
          />
          <Line
            type="monotone"
            dataKey="ganancia"
            name="Ganancia"
            stroke={COLOR_GANANCIA}
            strokeWidth={2.5}
            dot={{ r: muchosDias ? 3 : 4, fill: "#fff", strokeWidth: 2 }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
