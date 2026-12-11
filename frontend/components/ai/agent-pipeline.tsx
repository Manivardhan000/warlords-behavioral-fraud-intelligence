"use client";

import {
  Activity,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Radar,
  Scale,
  SearchCheck,
  Share2,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type { AgentExecution } from "@/lib/types";
import { cn, labelize } from "@/lib/utils";

const meta: Record<string, { icon: LucideIcon; tint: string; ring: string }> = {
  transaction_monitoring: { icon: Radar, tint: "text-sky-300", ring: "border-sky-400/25 bg-sky-400/[0.07]" },
  behavioral_analysis: { icon: Activity, tint: "text-cyan-300", ring: "border-cyan-400/25 bg-cyan-400/[0.07]" },
  network_intelligence: { icon: Share2, tint: "text-violet-300", ring: "border-violet-400/25 bg-violet-400/[0.07]" },
  fraud_investigation: { icon: SearchCheck, tint: "text-amber-300", ring: "border-amber-400/25 bg-amber-400/[0.07]" },
  decision_support: { icon: Scale, tint: "text-emerald-300", ring: "border-emerald-400/25 bg-emerald-400/[0.07]" },
};

export function AgentPipeline({ executions, compact = false }: { executions: AgentExecution[]; compact?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const sorted = [...(executions || [])].sort((a, b) => a.sequence - b.sequence);

  return (
    <div className="space-y-0">
      {sorted.map((execution, index) => {
        const config = meta[execution.agent_name] ?? meta.transaction_monitoring;
        const Icon = config.icon;
        const failed = execution.status === "failed";
        const expanded = open === execution.id;
        return (
          <div key={execution.id} className="relative flex gap-3.5">
            {index < sorted.length - 1 ? (
              <div className="absolute left-[19px] top-10 h-[calc(100%-18px)] w-px bg-gradient-to-b from-white/12 to-white/[0.03]" />
            ) : null}
            <div className={cn("relative z-10 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", config.ring)}>
              <Icon className={cn("h-[17px] w-[17px]", config.tint)} />
            </div>
            <div className={cn("min-w-0 flex-1", index < sorted.length - 1 ? "pb-5" : "")}>
              <button
                className="group flex w-full items-start justify-between gap-3 text-left"
                onClick={() => setOpen(expanded ? null : execution.id)}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-slate-200">{labelize(execution.agent_name)}</span>
                    <span className="font-mono text-[10px] text-slate-600">#{execution.sequence}</span>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
                        failed
                          ? "border-rose-400/25 bg-rose-400/10 text-rose-300"
                          : execution.status === "completed"
                            ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
                            : "border-slate-400/25 bg-slate-400/10 text-slate-300",
                      )}
                    >
                      {execution.status}
                    </span>
                    {execution.attempt > 1 ? <span className="text-[10px] text-amber-300/80">retry {execution.attempt}</span> : null}
                  </div>
                  {!compact ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{execution.summary || "No summary recorded."}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[10px] text-slate-500">{Math.round(execution.duration_ms)} ms</span>
                  <ChevronDown className={cn("h-3.5 w-3.5 text-slate-600 transition-transform", expanded && "rotate-180")} />
                </div>
              </button>
              {expanded ? (
                <div className="mt-2.5 space-y-2 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-400">
                    {failed ? <XCircle className="h-3.5 w-3.5 text-rose-400" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                    {failed ? execution.error || "Agent failed; deterministic fallback used." : execution.summary}
                  </div>
                  <pre className="max-h-40 overflow-auto rounded-lg bg-black/30 p-2.5 font-mono text-[10px] leading-relaxed text-slate-500">
                    {JSON.stringify(execution.output?.details ?? execution.output ?? {}, null, 2)}
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
      {sorted.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/10 px-4 py-6 text-xs text-slate-500">
          <CircleDashed className="h-4 w-4" />
          No agent executions recorded for this transaction yet.
        </div>
      ) : null}
    </div>
  );
}
