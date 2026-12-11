"use client";

import { motion } from "framer-motion";
import { cn, labelize } from "@/lib/utils";

const palette: Record<string, { stroke: string; text: string; glow: string }> = {
  low: { stroke: "#34d399", text: "text-emerald-300", glow: "rgba(52,211,153,0.35)" },
  medium: { stroke: "#fbbf24", text: "text-amber-300", glow: "rgba(251,191,36,0.35)" },
  high: { stroke: "#fb923c", text: "text-orange-300", glow: "rgba(251,146,60,0.4)" },
  critical: { stroke: "#fb7185", text: "text-rose-300", glow: "rgba(251,113,133,0.45)" },
};

export function RiskGauge({
  score,
  band,
  size = 210,
  label = "Risk score",
}: {
  score: number;
  band?: string | null;
  size?: number;
  label?: string;
}) {
  const value = Math.max(0, Math.min(100, score ?? 0));
  const resolvedBand = band || (value >= 90 ? "critical" : value >= 70 ? "high" : value >= 35 ? "medium" : "low");
  const tone = palette[resolvedBand] ?? palette.low;
  const arc = 267;

  return (
    <div className="relative flex flex-col items-center" style={{ width: size }}>
      <svg viewBox="0 0 200 122" width={size} height={size * 0.61} className="overflow-visible">
        <defs>
          <filter id={`glow-${resolvedBand}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d="M 20 110 A 80 80 0 0 1 180 110" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="10" strokeLinecap="round" />
        <motion.path
          d="M 20 110 A 80 80 0 0 1 180 110"
          fill="none"
          stroke={tone.stroke}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={arc}
          initial={{ strokeDashoffset: arc }}
          animate={{ strokeDashoffset: arc * (1 - value / 100) }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          filter={`url(#glow-${resolvedBand})`}
        />
        <text x="20" y="120" fill="rgba(100,116,139,0.7)" fontSize="7" textAnchor="middle">0</text>
        <text x="180" y="120" fill="rgba(100,116,139,0.7)" fontSize="7" textAnchor="middle">100</text>
      </svg>
      <div className="absolute inset-x-0 top-[58%] flex flex-col items-center">
        <div className={cn("font-display text-[42px] font-semibold leading-none tracking-tight", tone.text)}>
          {value.toFixed(1)}
        </div>
        <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</div>
        <div
          className={cn(
            "mt-2 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
            resolvedBand === "critical" && "border-rose-400/30 bg-rose-400/10 text-rose-300",
            resolvedBand === "high" && "border-orange-400/30 bg-orange-400/10 text-orange-300",
            resolvedBand === "medium" && "border-amber-400/30 bg-amber-400/10 text-amber-300",
            resolvedBand === "low" && "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
          )}
        >
          {labelize(resolvedBand)}
        </div>
      </div>
    </div>
  );
}
