"use client";

import { Activity, ArrowLeft, Building2, CircleAlert, GitBranch, History, ShieldCheck, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/badge";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { EmployeeCustomerDetail } from "@/lib/types";
import { cn, dateTime, labelize, money, percent, relative } from "@/lib/utils";

export default function CustomerProfilePage({ params }: { params: { id: string } }) {
  const { data, loading, error } = useApi<EmployeeCustomerDetail>(`/api/employee/customers/${params.id}`);

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-10 text-center">
        <CircleAlert className="mx-auto h-8 w-8 text-rose-400" />
        <p className="mt-3 text-sm text-rose-300">{error || "Customer not found."}</p>
        <Link href="/employee/customers" className="mt-4 inline-block text-xs text-sky-300 underline">Back to customers</Link>
      </div>
    );
  }

  const { customer, baseline, network, history, beneficiaries, cases } = data;
  const totalBalance = customer.accounts.reduce((sum, account) => sum + account.balance, 0);
  const openCases = cases.filter((item) => item.status !== "resolved").length;
  const maxAmount = Math.max(...history.map((item) => item.amount), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/employee/customers" className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 transition hover:text-slate-300">
            <ArrowLeft className="h-3 w-3" /> All customers
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">{customer.name}</h1>
            <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-slate-400">{customer.customer_ref}</span>
            <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">{labelize(customer.segment)}</span>
            {openCases ? <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">{openCases} open case{openCases > 1 ? "s" : ""}</span> : null}
          </div>
          <p className="mt-1 text-xs text-slate-500">{customer.email} · {customer.phone || "no phone"} · {customer.city || "—"} · {customer.occupation || "—"}</p>
        </div>
        <div className="panel px-4 py-3 text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Total balance</div>
          <div className="text-xl font-semibold text-slate-100">{money(totalBalance)}</div>
          <div className="text-[10px] text-slate-600">across {customer.accounts.length} accounts</div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Wallet className="h-4 w-4 text-sky-300" /> Accounts</div>
          <div className="mt-3 space-y-2">
            {customer.accounts.map((account) => (
              <div key={account.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-300">{account.account_number}</span>
                  <StatusBadge status={account.status} />
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="capitalize text-slate-500">{account.account_type}</span>
                  <span className="font-medium text-slate-200">{money(account.balance)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Activity className="h-4 w-4 text-cyan-300" /> Behavioral baseline</div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Metric label="Median" value={money(baseline.median_amount)} />
            <Metric label="p95" value={money(baseline.p95_amount)} />
            <Metric label="Daily p95" value={money(baseline.daily_spending_p95)} />
            <Metric label="Samples" value={String(baseline.sample_size)} />
            <Metric label="Active days" value={String(baseline.active_days)} />
            <Metric label="Confidence" value={percent(baseline.confidence)} />
          </div>
          <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.06] px-3 py-2 text-[11px]">
            <span className="text-slate-500">Data quality</span>
            <span className={cn("font-semibold capitalize", baseline.data_quality === "strong" ? "text-emerald-300" : baseline.data_quality === "limited" ? "text-amber-300" : "text-slate-400")}>{labelize(baseline.data_quality)}</span>
          </div>
          <div className="mt-2 text-[10px] leading-relaxed text-slate-600">
            Typical hours {baseline.typical_hours?.slice(0, 6).map((hour: number) => `${hour}:00`).join(", ") || "—"} · period {baseline.period_days} days
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><GitBranch className="h-4 w-4 text-violet-300" /> Network exposure</div>
          <div className="mt-4 space-y-3">
            <NetworkBar label="Shared devices" value={network.shared_devices} danger />
            <NetworkBar label="Mule beneficiaries" value={network.mule_beneficiaries} danger />
            <NetworkBar label="Connected entities" value={network.connected_entities} />
          </div>
          <div className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[10px] leading-relaxed text-slate-500">
            Shared devices count devices used by more than one customer. Mule beneficiaries receive funds from three or more customers.
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="panel">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Recent debit activity</h3>
              <p className="mt-0.5 text-xs text-slate-500">Last {history.length} debits across all accounts, oldest first.</p>
            </div>
            <History className="h-4 w-4 text-slate-500" />
          </div>
          {history.length ? (
            <div className="px-5 py-4">
              <div className="flex h-24 items-end gap-[3px]">
                {history.map((item) => (
                  <div key={item.id} className="group relative flex-1">
                    <div
                      className={cn("w-full rounded-t-sm transition", item.status === "held" ? "bg-amber-400/70" : item.status === "rejected" ? "bg-rose-400/70" : "bg-sky-400/60 group-hover:bg-sky-300/80")}
                      style={{ height: `${Math.max(4, (item.amount / maxAmount) * 92)}px` }}
                      title={`${money(item.amount)} · ${item.counterparty_name} · ${dateTime(item.occurred_at)}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-slate-600">
                <span>{history[0] ? dateTime(history[0].occurred_at) : ""}</span>
                <span>{history[history.length - 1] ? dateTime(history[history.length - 1].occurred_at) : ""}</span>
              </div>
              <div className="mt-4 max-h-80 divide-y divide-white/[0.04] overflow-y-auto rounded-xl border border-white/[0.06]">
                {[...history].reverse().map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <div className="text-[11px] text-slate-300">{item.counterparty_name || "—"}</div>
                      <div className="text-[10px] text-slate-600">{relative(item.occurred_at)}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-slate-200">{money(item.amount)}</span>
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : <EmptyState icon={Activity} title="No debit history" description="This customer has no outgoing transfers on record." />}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><UserRound className="h-4 w-4 text-sky-300" /> Profile</div>
            <div className="mt-3 space-y-2 text-[11px]">
              <Fact label="Customer ref" value={customer.customer_ref} mono />
              <Fact label="Risk tier" value={labelize(customer.risk_tier)} />
              <Fact label="Segment" value={labelize(customer.segment)} />
              <Fact label="City" value={customer.city || "—"} />
              <Fact label="Occupation" value={customer.occupation || "—"} />
              <Fact label="Email" value={customer.email} />
            </div>
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Building2 className="h-4 w-4 text-amber-300" /> Beneficiaries</div>
            {beneficiaries.length ? (
              <div className="mt-3 space-y-2">
                {beneficiaries.map((beneficiary) => (
                  <div key={beneficiary.id} className="rounded-xl border border-white/[0.06] px-3 py-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-200">{beneficiary.name}</span>
                      <span className={cn("text-[9px] font-semibold uppercase", beneficiary.trust_level === "trusted" ? "text-emerald-300" : "text-amber-300")}>{beneficiary.trust_level}</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-600">{beneficiary.account_number} · {beneficiary.bank_name}</div>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-[11px] text-slate-500">No saved beneficiaries.</p>}
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><ShieldCheck className="h-4 w-4 text-violet-300" /> Fraud cases</div>
            {cases.length ? (
              <div className="mt-3 space-y-2">
                {cases.map((item) => (
                  <Link key={item.id} href={`/employee/cases/${item.id}`} className="flex items-center justify-between rounded-xl border border-white/[0.06] px-3 py-2 text-[11px] transition hover:bg-white/[0.04]">
                    <div>
                      <div className="font-mono text-sky-300">{item.case_ref}</div>
                      <div className="text-[10px] text-slate-600">{money(item.transaction?.amount ?? 0)} · {relative(item.created_at)}</div>
                    </div>
                    <StatusBadge status={item.status} />
                  </Link>
                ))}
              </div>
            ) : <p className="mt-3 text-[11px] text-slate-500">No cases recorded for this customer.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div>
      <div className="mt-0.5 text-xs font-semibold text-slate-200">{value}</div>
    </div>
  );
}

function NetworkBar({ label, value, danger = false }: { label: string; value: number; danger?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className={cn("font-mono", value > 0 && danger ? "text-amber-300" : "text-slate-300")}>{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
        <div className={cn("h-full rounded-full", value > 0 && danger ? "bg-amber-400/80" : "bg-violet-400/70")} style={{ width: `${Math.min(100, value * 12)}%` }} />
      </div>
    </div>
  );
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-500">{label}</span>
      <span className={cn("truncate text-right text-slate-300", mono && "font-mono text-[10px]")}>{value}</span>
    </div>
  );
}
