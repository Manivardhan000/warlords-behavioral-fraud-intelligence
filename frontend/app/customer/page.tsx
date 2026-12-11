"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { AlertItem, CustomerProfileData, Paginated, Transaction } from "@/lib/types";
import { cn, dateTime, labelize, money, relative } from "@/lib/utils";

export default function CustomerDashboard() {
  const { data: profile, loading, error, refresh } = useApi<CustomerProfileData>("/api/customer/profile");
  const { data: txns } = useApi<Paginated<Transaction>>("/api/customer/transactions?page_size=30");
  const { data: alerts } = useApi<{ items: AlertItem[]; total: number }>("/api/customer/alerts");
  const [hidden, setHidden] = useState(false);

  const pending = useMemo(
    () => (alerts?.items ?? []).filter((item) => item.verification?.status === "requested"),
    [alerts],
  );

  if (loading) return <PageSkeleton />;
  if (error || !profile) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{error || "Could not load your account."}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
      </div>
    );
  }

  const account = profile.accounts[0];
  const recent = txns?.items.slice(0, 6) ?? [];
  const spendSeries = (txns?.items ?? []).slice(0, 18).reverse();
  const maxSpend = Math.max(...spendSeries.map((item) => item.amount), 1);
  const monthSpend = (txns?.items ?? []).reduce((sum, item) => sum + (item.direction === "debit" ? item.amount : 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-300/70">Personal banking</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-50">Hello, {profile.user.name.split(" ")[0]}.</h1>
          <p className="mt-1 text-xs text-slate-500">Your accounts, activity and security — all in one calm place.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setHidden((value) => !value)}>
            {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />} {hidden ? "Show balance" : "Hide balance"}
          </Button>
          <Link href="/customer/transfer" className="inline-flex h-9 items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400">
            <ArrowUpRight className="h-3.5 w-3.5" /> Send money
          </Link>
        </div>
      </div>

      {pending.length ? (
        <Link href="/customer/alerts" className="panel flex flex-wrap items-center justify-between gap-3 border-amber-400/25 bg-amber-400/[0.06] p-4 transition hover:bg-amber-400/[0.09]">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10"><BellRing className="h-4 w-4 text-amber-300" /></span>
            <div>
              <div className="text-xs font-semibold text-amber-200">{pending.length} transfer{pending.length > 1 ? "s" : ""} need{pending.length === 1 ? "s" : ""} your confirmation</div>
              <div className="text-[11px] text-amber-200/60">Confirm whether you initiated the transfer from Security Alerts.</div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-amber-300" />
        </Link>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <div className="relative overflow-hidden rounded-2xl border border-sky-400/20 bg-gradient-to-br from-[#0b1a3a] via-[#0a1530] to-[#0b1226] p-6">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-violet-500/15 blur-3xl" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11px] text-slate-400"><Wallet className="h-4 w-4 text-sky-300" /> Available balance</div>
              <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">{account?.status ?? "active"}</span>
            </div>
            <div className="mt-4 font-display text-[42px] font-semibold leading-none tracking-tight text-white">
              {hidden ? "₹ ••••••" : money(account?.balance ?? 0)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
              <span className="font-mono">{account?.account_number}</span>
              <span className="text-slate-600">·</span>
              <span className="capitalize">{account?.account_type} account</span>
              <span className="text-slate-600">·</span>
              <span>{account?.currency}</span>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2">
              <Stat label="Spent (recent)" value={money(monthSpend)} />
              <Stat label="Transfers" value={String(txns?.total ?? 0)} />
              <Stat label="Median" value={money(profile.summary.median_transfer)} />
            </div>
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Spending rhythm</h3>
            <span className="text-[10px] uppercase tracking-wider text-slate-500">last {spendSeries.length}</span>
          </div>
          {spendSeries.length ? (
            <>
              <div className="mt-5 flex h-28 items-end gap-1.5">
                {spendSeries.map((item) => (
                  <div key={item.id} className="group relative flex-1">
                    <div
                      className={cn("w-full rounded-t", item.status === "held" || item.under_review ? "bg-amber-400/70" : "bg-sky-400/60")}
                      style={{ height: `${Math.max(6, (item.amount / maxSpend) * 100)}px` }}
                      title={`${money(item.amount)} · ${item.counterparty_name}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-1.5 text-[11px]">
                <div className="flex justify-between"><span className="text-slate-500">Typical hours</span><span className="text-slate-300">{profile.summary.typical_hours?.slice(0, 4).map((hour) => `${hour}:00`).join(", ") || "—"}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Profile quality</span><span className="capitalize text-slate-300">{labelize(profile.summary.data_quality)}</span></div>
              </div>
            </>
          ) : <EmptyState icon={Sparkles} title="No spending yet" description="Your spending rhythm appears after a few transfers." />}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="panel">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Recent activity</h3>
              <p className="mt-0.5 text-xs text-slate-500">Your last six transactions</p>
            </div>
            <Link href="/customer/transactions" className="flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200">View all <ArrowRight className="h-3 w-3" /></Link>
          </div>
          {recent.length ? (
            <div className="divide-y divide-white/[0.04]">
              {recent.map((txn) => (
                <div key={txn.id} className="flex items-center gap-3 px-5 py-3.5">
                  <span className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                    txn.direction === "credit" ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300" : "border-sky-400/20 bg-sky-400/[0.07] text-sky-300",
                  )}>
                    {txn.direction === "credit" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-200">{txn.counterparty_name || txn.description}</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">{dateTime(txn.occurred_at)}</div>
                  </div>
                  <div className="text-right">
                    <div className={cn("text-xs font-semibold", txn.direction === "credit" ? "text-emerald-300" : "text-slate-100")}>
                      {txn.direction === "credit" ? "+" : "−"}{money(txn.amount)}
                    </div>
                    <div className="mt-0.5 flex items-center justify-end gap-1.5">
                      {txn.under_review ? <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[9px] text-amber-300">Under review</span> : null}
                      <StatusBadge status={txn.status} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState icon={ArrowDownLeft} title="No transactions yet" description="Send your first simulated transfer to see it here." />}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Your security</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              We compare each transfer with your own normal pattern — amount, timing, frequency and recipient. Anything unusual is reviewed before it completes.
            </p>
            <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <span className="text-[11px] text-slate-400">Pending confirmations</span>
              <span className={cn("font-mono text-xs", pending.length ? "text-amber-300" : "text-emerald-300")}>{pending.length}</span>
            </div>
            <Link href="/customer/alerts" className="mt-3 inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200">
              Open security alerts <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Sparkles className="h-4 w-4 text-violet-300" /> Personal insights</div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Your median transfer is <span className="text-slate-300">{money(profile.summary.median_transfer)}</span>. Transfers well above that or at unusual hours may be confirmed with you first.
            </p>
            <Link href="/customer/insights" className="mt-3 inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200">
              See your insights <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 truncate text-xs font-semibold text-slate-100">{value}</div>
    </div>
  );
}
