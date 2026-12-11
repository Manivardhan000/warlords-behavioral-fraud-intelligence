"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const COLORS: Record<string, string> = {
  low: "#34d399",
  medium: "#fbbf24",
  high: "#fb923c",
  critical: "#fb7185",
};

export function RiskDonut({
  data,
  height = 220,
}: {
  data: Record<string, number>;
  height?: number;
}) {
  const rows = ["low", "medium", "high", "critical"].map((key) => ({
    name: key.charAt(0).toUpperCase() + key.slice(1),
    key,
    value: Number(data?.[key] ?? 0),
  }));
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={rows}
            dataKey="value"
            nameKey="name"
            innerRadius="62%"
            outerRadius="88%"
            paddingAngle={3}
            stroke="none"
            isAnimationActive
          >
            {rows.map((row) => (
              <Cell key={row.key} fill={COLORS[row.key]} fillOpacity={0.9} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: "#0d162e",
              border: "1px solid rgba(148,163,184,0.18)",
              borderRadius: 12,
              fontSize: 12,
              color: "#e2e8f0",
            }}
            itemStyle={{ color: "#e2e8f0" }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-3xl font-semibold text-white">{total}</span>
        <span className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Assessed</span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: COLORS[row.key] }} />
              {row.name}
            </span>
            <span className="font-mono text-slate-300">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
