"use client";

import { Activity, Clock3, Lock, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { CustomerInsights } from "@/lib/types";
import { cn, labelize, money } from "@/lib/utils";

export default function InsightsPage() {
  const { data, loading, error } = useApi<CustomerInsights>("/api/customer/insights");

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-10 text-center">
        <p className="text-sm text-rose-300">{error || "Insights unavailable."}</p>
      </div>
    );
  }

  const { baseline, last_30_days: recent, tips } = data;
  const average = recent.transactions ? recent.spent / recent.transactions : 0;
  const typical = baseline.median_amount ?? 0;
  const comparisonMax = Math.max(average, typical, 1);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300/70">Personal insights</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-50">How your account usually behaves</h1>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
          These insights come from your own transaction history. We use the same baseline privately to spot transfers that look different — you only ever see the summary, never internal investigation details.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Median transfer" value={money(baseline.median_amount)} hint="Your typical amount" icon={Wallet} />
        <Tile label="High-end transfer" value={money(baseline.p95_amount)} hint="95th percentile of your history" icon={Activity} />
        <Tile label="Spent in 30 days" value={money(recent.spent)} hint={`${recent.transactions} transactions`} icon={Sparkles} />
        <Tile label="Profile strength" value={labelize(baseline.data_quality)} hint={`${baseline.sample_size} samples`} icon={ShieldCheck} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="panel p-5">
          <h3 className="text-sm font-semibold text-slate-100">Your usual amount vs recent average</h3>
          <p className="mt-0.5 text-xs text-slate-500">Transfers far above your median are more likely to be confirmed with you first.</p>
          <div className="mt-6 space-y-5">
            <Bar label="Your median transfer" value={typical} max={comparisonMax} tone="sky" />
            <Bar label="Average of last 30 days" value={average} max={comparisonMax} tone="violet" />
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-600">Reviewed transfers</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-200">{recent.reviewed} in 30 days</div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-600">Unusual for you</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-200">{recent.unusual} in 30 days</div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Clock3 className="h-4 w-4 text-cyan-300" /> When you usually transact</div>
            {baseline.typical_hours?.length ? (
              <>
                <p className="mt-1 text-[11px] text-slate-500">Transfers outside these hours may be reviewed.</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {baseline.typical_hours.map((hour) => (
                    <span key={hour} className="rounded-lg border border-sky-400/20 bg-sky-400/[0.06] px-2 py-1 font-mono text-[10px] text-sky-200">{String(hour).padStart(2, "0")}:00</span>
                  ))}
                </div>
              </>
            ) : <EmptyState icon={Clock3} title="Not enough history" description="Your usual hours appear after more transfers." />}
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Lock className="h-4 w-4 text-emerald-300" /> Privacy</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Your behavioral profile is private to your account. Fraud analysts see investigation notes only when a transfer is flagged, never your everyday browsing or unrelated data.
            </p>
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Simple habits that keep you safe</div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {tips.map((tip, index) => (
            <div key={tip} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
              <div className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] font-mono text-[10px] text-slate-400">{index + 1}</div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{tip}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, hint, icon: Icon }: { label: string; value: string; hint: string; icon: typeof Wallet }) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</span>
        <Icon className="h-4 w-4 text-slate-500" />
      </div>
      <div className="mt-2 font-display text-xl font-semibold capitalize text-slate-100">{value}</div>
      <div className="mt-0.5 text-[10px] text-slate-600">{hint}</div>
    </div>
  );
}

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: "sky" | "violet" }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-300">{money(value)}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.05]">
        <div
          className={cn("h-full rounded-full bg-gradient-to-r", tone === "sky" ? "from-sky-500 to-cyan-300" : "from-violet-500 to-fuchsia-400")}
          style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
        />
      </div>
    </div>
  );
}
