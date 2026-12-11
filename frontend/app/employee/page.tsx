"use client";

import {
  ArrowRight,
  BellRing,
  CalendarClock,
  FolderSearch,
  ShieldAlert,
  ShieldCheck,
  TimerReset,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { RiskDonut } from "@/components/charts/risk-donut";
import { VolumeChart } from "@/components/charts/volume-chart";
import { RiskBadge, StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { useApi } from "@/lib/use-api";
import type { EmployeeOverview } from "@/lib/types";
import { compactMoney, money, relative } from "@/lib/utils";

export default function EmployeeDashboard() {
  const { data, loading, error, refresh } = useApi<EmployeeOverview>("/api/employee/overview");

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{error || "Overview unavailable."}</p>
        <button onClick={refresh} className="mt-3 text-xs text-sky-300 underline">Retry</button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Fraud operations"
        title="Good evening, analyst"
        description="Your live queue across the synthetic bank. Every alert below is traceable to baseline, evidence and agent execution."
        actions={
          <Link href="/employee/transactions?risk=medium_plus" className="inline-flex items-center gap-2 rounded-xl border border-sky-400/25 bg-sky-400/10 px-4 py-2.5 text-xs font-medium text-sky-200 transition hover:bg-sky-400/20">
            <ShieldAlert className="h-3.5 w-3.5" /> Triage flagged queue
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open cases" value={data.stats.open_cases} hint={`${data.stats.my_open_cases} assigned to you`} icon={FolderSearch} accent="sky" />
        <StatCard label="High & critical" value={data.stats.critical_alerts + data.stats.high_alerts} hint={`${data.stats.critical_alerts} critical · ${data.stats.high_alerts} high`} icon={ShieldAlert} accent="rose" />
        <StatCard label="Held transfers" value={data.stats.held_transactions} hint="Awaiting analyst decision" icon={TimerReset} accent="amber" />
        <StatCard label="Awaiting verification" value={data.stats.awaiting_verification} hint={`${data.stats.resolved_cases} cases resolved`} icon={BellRing} accent="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel xl:col-span-2">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Banking activity</h3>
              <p className="mt-0.5 text-xs text-slate-500">Debit volume and flagged transactions over 14 days</p>
            </div>
            <span className="font-mono text-[10px] text-slate-500">{compactMoney(data.daily.reduce((sum, day) => sum + day.volume, 0))} total</span>
          </div>
          <div className="p-4">
            <VolumeChart data={data.daily} height={260} />
          </div>
        </div>
        <div className="panel p-5">
          <h3 className="text-sm font-semibold text-slate-100">Risk mix</h3>
          <p className="mt-0.5 text-xs text-slate-500">{data.stats.flagged_transactions} flagged of {data.stats.total_transactions} transactions</p>
          <div className="mt-3">
            <RiskDonut data={data.risk_distribution} height={200} />
          </div>
          <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Hold threshold</span>
            <span className="font-mono text-slate-300">≥ 70</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel xl:col-span-2">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Latest flagged transactions</h3>
              <p className="mt-0.5 text-xs text-slate-500">Ordered by most recent assessment</p>
            </div>
            <Link href="/employee/transactions" className="flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {data.recent_flagged.length ? (
            <div className="divide-y divide-white/[0.04]">
              {data.recent_flagged.map((txn) => (
                <Link key={txn.id} href={`/employee/transactions/${txn.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-white/[0.025]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-300">{txn.reference}</span>
                      <RiskBadge band={txn.risk?.classification} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>{txn.customer?.name ?? txn.counterparty_name}</span>
                      <span className="text-slate-700">·</span>
                      <span className="truncate">{txn.counterparty_name}</span>
                      <span className="text-slate-700">·</span>
                      <span>{relative(txn.occurred_at)}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[13px] font-semibold text-slate-200">{money(txn.amount)}</div>
                    <div className="mt-0.5 flex items-center justify-end gap-1.5">
                      <StatusBadge status={txn.status} />
                    </div>
                  </div>
                  <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-slate-600 sm:block" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState icon={ShieldCheck} title="No flagged transactions" description="The queue is clear right now." />
          )}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Analyst workload</h3>
              <UsersRound className="h-4 w-4 text-slate-500" />
            </div>
            <div className="mt-4 space-y-3">
              {data.workload.map((person) => {
                const total = Math.max(1, person.open_cases + person.resolved_cases);
                return (
                  <div key={person.id}>
                    <div className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">{person.name}{person.is_me ? <span className="ml-1.5 text-sky-400">you</span> : null}</span>
                      <span className="font-mono text-slate-500">{person.open_cases} open · {person.resolved_cases} closed</span>
                    </div>
                    <div className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                      <div className="bg-sky-400/90" style={{ width: `${(person.open_cases / total) * 100}%` }} />
                      <div className="bg-emerald-400/70" style={{ width: `${(person.resolved_cases / total) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10px] text-slate-500">
              <span className="flex items-center gap-1.5"><CalendarClock className="h-3 w-3" /> Latest activity</span>
              <span>{data.recent_flagged[0] ? relative(data.recent_flagged[0].occurred_at) : "—"}</span>
            </div>
          </div>

          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Queue shortcuts</h3>
            <div className="mt-3 space-y-2">
              {[
                { href: "/employee/transactions?risk=critical", label: "Critical alerts", detail: `${data.risk_distribution.critical ?? 0} transactions` },
                { href: "/employee/cases?status=awaiting_customer", label: "Awaiting customer", detail: `${data.stats.awaiting_verification} verifications` },
                { href: "/employee/cases?status=escalated", label: "Escalated cases", detail: "Requires senior review" },
              ].map((item) => (
                <Link key={item.href} href={item.href} className="flex items-center justify-between rounded-xl border border-white/[0.06] px-3 py-2.5 text-[11px] text-slate-400 transition hover:bg-white/[0.04] hover:text-slate-200">
                  <span>{item.label}</span>
                  <span className="text-[10px] text-slate-600">{item.detail}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
