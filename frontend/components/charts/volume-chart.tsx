"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compactMoney } from "@/lib/utils";

export function VolumeChart({
  data,
  height = 260,
  showFlagged = true,
}: {
  data: Array<{ date: string; volume: number; count: number; flagged?: number }>;
  height?: number;
  showFlagged?: boolean;
}) {
  const rows = (data || []).map((row) => ({
    ...row,
    day: row.date?.slice(5) ?? "",
  }));

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <defs>
            <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(148,163,184,0.07)" vertical={false} />
          <XAxis dataKey="day" tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(value) => compactMoney(Number(value))}
          />
          <Tooltip
            contentStyle={{
              background: "#0d162e",
              border: "1px solid rgba(148,163,184,0.18)",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelStyle={{ color: "#94a3b8" }}
            formatter={(value: number, name: string) =>
              name === "volume" ? [compactMoney(value), "Volume"] : [value, name === "flagged" ? "Flagged" : "Count"]
            }
          />
          <Area type="monotone" dataKey="volume" stroke="#38bdf8" strokeWidth={2} fill="url(#volumeFill)" />
          {showFlagged ? (
            <Line type="monotone" dataKey="flagged" stroke="#fb7185" strokeWidth={1.6} dot={false} strokeDasharray="4 4" />
          ) : null}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
