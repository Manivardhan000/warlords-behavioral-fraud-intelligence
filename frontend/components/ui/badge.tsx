import { cn, labelize, riskTone, statusTone } from "@/lib/utils";

export function Badge({
  children,
  className,
  tone,
}: {
  children: React.ReactNode;
  className?: string;
  tone?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300",
        tone,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RiskBadge({ band, className }: { band?: string | null; className?: string }) {
  if (!band) {
    return (
      <Badge tone="text-slate-400 border-slate-400/20 bg-slate-400/[0.06]" className={className}>
        Unassessed
      </Badge>
    );
  }
  return (
    <Badge tone={riskTone[band] ?? "text-slate-300 border-slate-400/25 bg-slate-400/10"} className={className}>
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          band === "low" && "bg-emerald-400",
          band === "medium" && "bg-amber-400",
          band === "high" && "bg-orange-400",
          band === "critical" && "bg-rose-400",
          !riskTone[band] && "bg-slate-400",
        )}
      />
      {labelize(band)}
    </Badge>
  );
}

export function StatusBadge({ status, className }: { status?: string | null; className?: string }) {
  const value = status || "unknown";
  return (
    <Badge tone={statusTone[value] ?? "text-slate-300 border-slate-400/25 bg-slate-400/10"} className={className}>
      {labelize(value)}
    </Badge>
  );
}
