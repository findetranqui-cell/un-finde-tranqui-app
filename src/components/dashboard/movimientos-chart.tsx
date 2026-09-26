"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function MovimientosChart({
  data,
}: {
  data: { dia: string; entradas: number; salidas: number }[];
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e5ea" />
          <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
          <Tooltip
            cursor={{ fill: "#eff6ff" }}
            contentStyle={{ borderRadius: 8, borderColor: "#e2e5ea", fontSize: 13 }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="entradas" name="Entradas" stackId="m" fill="#1e40af" />
          <Bar dataKey="salidas" name="Salidas" stackId="m" fill="#93c5fd" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
