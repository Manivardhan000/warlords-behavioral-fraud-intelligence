"use client";

import { ArrowUpRight, BriefcaseBusiness, FolderOpen, SearchX, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { FraudCase, Paginated } from "@/lib/types";
import { cn, dateTime, labelize, money, relative, riskTone } from "@/lib/utils";

const STATUSES = [
  { value: "", label: "All statuses" },
  { value: "open", label: "Open" },
  { value: "in_review", label: "In review" },
  { value: "awaiting_customer", label: "Awaiting customer" },
  { value: "escalated", label: "Escalated" },
  { value: "resolved", label: "Resolved" },
];

const PRIORITIES = [
  { value: "", label: "All priorities" },
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

function CasesInner() {
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get("status") || "");
  const [priority, setPriority] = useState("");
  const [mine, setMine] = useState(params.get("mine") === "true");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => setPage(1), [status, priority, mine]);

  const query = useMemo(() => {
    const items = new URLSearchParams();
    if (status) items.set("status", status);
    if (priority) items.set("priority", priority);
    if (mine) items.set("mine", "true");
    items.set("page", String(page));
    items.set("page_size", "15");
    return `/api/employee/cases?${items.toString()}`;
  }, [status, priority, mine, page]);

  const { data, loading, error, refresh } = useApi<Paginated<FraudCase>>(query);

  const items = useMemo(
    () => (data?.items ?? []).filter((item) => {
      if (!search.trim()) return true;
      const term = search.trim().toLowerCase();
      return [item.case_ref, item.customer?.name, item.transaction?.reference, item.assignee]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    }),
    [data, search],
  );
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Investigation"
        title="Fraud cases"
        description="Every escalated or high-risk transaction becomes a tracked case with assignment, notes, customer verification and an audited decision."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <QuickCard label="Open" value={data?.items.filter((item) => item.status === "open").length ?? "—"} hint="freshly queued" />
        <QuickCard label="Awaiting customer" value={data?.items.filter((item) => item.status === "awaiting_customer").length ?? "—"} hint="verification pending" />
        <QuickCard label="Escalated" value={data?.items.filter((item) => item.status === "escalated").length ?? "—"} hint="senior review" />
        <QuickCard label="Resolved" value={data?.items.filter((item) => item.status === "resolved").length ?? "—"} hint="this page" />
      </div>

      <div className="panel">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 lg:flex-row lg:items-center">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by case ref, customer, transaction or assignee…"
            className="flex-1"
            aria-label="Filter cases"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs text-slate-200 outline-none focus:border-sky-400/40"
              aria-label="Filter status"
            >
              {STATUSES.map((option) => <option key={option.value} value={option.value} className="bg-slate-950">{option.label}</option>)}
            </select>
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs text-slate-200 outline-none focus:border-sky-400/40"
              aria-label="Filter priority"
            >
              {PRIORITIES.map((option) => <option key={option.value} value={option.value} className="bg-slate-950">{option.label}</option>)}
            </select>
            <button
              onClick={() => setMine((value) => !value)}
              className={cn(
                "h-10 rounded-xl border px-3 text-xs transition",
                mine ? "border-sky-400/30 bg-sky-400/10 text-sky-200" : "border-white/10 text-slate-400 hover:text-slate-200",
              )}
            >
              My cases
            </button>
            <Button variant="ghost" size="sm" onClick={() => { setStatus(""); setPriority(""); setMine(false); setSearch(""); }}>Clear</Button>
          </div>
        </div>

        {loading ? (
          <div className="p-4"><TableSkeleton rows={7} /></div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-rose-300">{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
          </div>
        ) : !items.length ? (
          <EmptyState icon={search ? SearchX : FolderOpen} title={search ? "No matching cases" : "No cases in this view"} description="Try a different status filter or clear the search." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Customer</th>
                    <th>Transaction</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Risk</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Assignee</th>
                    <th>Updated</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="cursor-pointer">
                      <td>
                        <Link href={`/employee/cases/${item.id}`} className="font-mono text-[11px] text-sky-300 hover:text-sky-200">{item.case_ref}</Link>
                        <div className="mt-0.5 text-[10px] text-slate-600">{labelize(item.source)}</div>
                      </td>
                      <td>
                        <div className="text-xs text-slate-200">{item.customer?.name ?? "—"}</div>
                        <div className="text-[10px] text-slate-600">{item.customer?.customer_ref}</div>
                      </td>
                      <td className="font-mono text-[10px] text-slate-400">{item.transaction?.reference ?? "—"}</td>
                      <td className="text-right text-xs text-slate-200">{money(item.transaction?.amount ?? 0)}</td>
                      <td className="text-right">
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px]", riskTone[item.risk_score >= 90 ? "critical" : item.risk_score >= 70 ? "high" : item.risk_score >= 35 ? "medium" : "low"])}>
                          {item.risk_score.toFixed(1)}
                        </span>
                      </td>
                      <td><span className="text-[11px] capitalize text-slate-300">{item.priority}</span></td>
                      <td><StatusBadge status={item.status} /></td>
                      <td className="text-[11px] text-slate-400">{item.assignee ?? <span className="text-slate-600">Unassigned</span>}</td>
                      <td className="whitespace-nowrap text-[11px] text-slate-500">{relative(item.updated_at)}</td>
                      <td className="text-right">
                        <Link href={`/employee/cases/${item.id}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-sky-400/30 hover:text-sky-300" aria-label={`Open ${item.case_ref}`}>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:flex-row">
              <span className="text-[11px] text-slate-500">{data ? `${data.total} cases` : ""}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                <span className="px-2 font-mono text-[11px] text-slate-400">{page} / {totalPages}</span>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function QuickCard({ label, value, hint }: { label: string; value: number | string; hint: string }) {
  return (
    <div className="panel flex items-center gap-3 p-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03]">
        {label === "Escalated" ? <ShieldAlert className="h-4 w-4 text-rose-300" /> : <BriefcaseBusiness className="h-4 w-4 text-sky-300" />}
      </div>
      <div>
        <div className="text-lg font-semibold text-slate-100">{value}</div>
        <div className="text-[10px] uppercase tracking-wider text-slate-500">{label} · {hint}</div>
      </div>
    </div>
  );
}

export default function CasesPage() {
  return (
    <Suspense fallback={<div className="p-4"><TableSkeleton rows={7} /></div>}>
      <CasesInner />
    </Suspense>
  );
}
