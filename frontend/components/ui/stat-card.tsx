import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "sky",
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon: LucideIcon;
  accent?: "sky" | "violet" | "emerald" | "amber" | "rose" | "slate";
  className?: string;
}) {
  const accents: Record<string, string> = {
    sky: "from-sky-500/15 to-transparent text-sky-300 border-sky-400/20",
    violet: "from-violet-500/15 to-transparent text-violet-300 border-violet-400/20",
    emerald: "from-emerald-500/15 to-transparent text-emerald-300 border-emerald-400/20",
    amber: "from-amber-500/15 to-transparent text-amber-300 border-amber-400/20",
    rose: "from-rose-500/15 to-transparent text-rose-300 border-rose-400/20",
    slate: "from-slate-500/15 to-transparent text-slate-300 border-slate-400/20",
  };
  return (
    <div className={cn("panel panel-hover relative overflow-hidden p-5", className)}>
      <div className={cn("pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-gradient-to-br blur-2xl", accents[accent])} />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="label">{label}</p>
          <p className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-white">{value}</p>
          {hint ? <div className="mt-1.5 text-xs text-slate-500">{hint}</div> : null}
        </div>
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl border bg-white/[0.03]", accents[accent])}>
          <Icon className="h-[18px] w-[18px]" />
        </div>
      </div>
    </div>
  );
}
