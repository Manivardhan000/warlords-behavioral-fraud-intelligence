"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Filter, Search, SearchX, ShieldAlert, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RiskBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { Paginated, Transaction } from "@/lib/types";
import { dateTime, money } from "@/lib/utils";

const RISK_OPTIONS = [
  { value: "", label: "All risk bands" },
  { value: "medium_plus", label: "Flagged (medium+)" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
  { value: "low", label: "Low" },
];

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "completed", label: "Completed" },
  { value: "held", label: "Held" },
  { value: "rejected", label: "Rejected" },
  { value: "reported", label: "Reported" },
];

function TransactionsInner() {
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [risk, setRisk] = useState(params.get("risk") || "");
  const [status, setStatus] = useState(params.get("status") || "");
  const [sort, setSort] = useState("date_desc");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo(() => {
    const items = new URLSearchParams();
    if (debounced) items.set("q", debounced);
    if (risk) items.set("risk", risk);
    if (status) items.set("status", status);
    if (sort) items.set("sort", sort);
    if (minAmount) items.set("min_amount", minAmount);
    if (maxAmount) items.set("max_amount", maxAmount);
    items.set("page", String(page));
    items.set("page_size", "15");
    return `/api/employee/transactions?${items.toString()}`;
  }, [debounced, risk, status, sort, minAmount, maxAmount, page]);

  const { data, loading, error, refresh } = useApi<Paginated<Transaction>>(query);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const activeFilters = Boolean(risk || status || minAmount || maxAmount || debounced);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Monitoring"
        title="Transactions"
        description="Every synthetic transfer with its model assessment, status and customer trail. Open any row for the full evidence chain."
        actions={
          <Link href="/employee/reports" className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs text-slate-300 transition hover:bg-white/[0.05]">
            Reports <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <div className="panel">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search reference, customer, account or counterparty…"
              className="pl-9"
              aria-label="Search transactions"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <ShieldAlert className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <select
                value={risk}
                onChange={(event) => { setRisk(event.target.value); setPage(1); }}
                className="h-10 appearance-none rounded-xl border border-white/10 bg-white/[0.03] pl-8 pr-8 text-xs text-slate-200 outline-none focus:border-sky-400/40"
                aria-label="Filter by risk"
              >
                {RISK_OPTIONS.map((option) => <option key={option.value} value={option.value} className="bg-slate-950">{option.label}</option>)}
              </select>
            </div>
            <div className="relative">
              <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <select
                value={status}
                onChange={(event) => { setStatus(event.target.value); setPage(1); }}
                className="h-10 appearance-none rounded-xl border border-white/10 bg-white/[0.03] pl-8 pr-8 text-xs text-slate-200 outline-none focus:border-sky-400/40"
                aria-label="Filter by status"
              >
                {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value} className="bg-slate-950">{option.label}</option>)}
              </select>
            </div>
            <div className="relative">
              <SlidersHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className="h-10 appearance-none rounded-xl border border-white/10 bg-white/[0.03] pl-8 pr-8 text-xs text-slate-200 outline-none focus:border-sky-400/40"
                aria-label="Sort transactions"
              >
                <option value="date_desc" className="bg-slate-950">Newest first</option>
                <option value="date_asc" className="bg-slate-950">Oldest first</option>
                <option value="amount_desc" className="bg-slate-950">Amount high → low</option>
                <option value="amount_asc" className="bg-slate-950">Amount low → high</option>
                <option value="risk_desc" className="bg-slate-950">Risk score</option>
              </select>
            </div>
            <Input
              value={minAmount}
              onChange={(event) => { setMinAmount(event.target.value.replace(/[^\d.]/g, "")); setPage(1); }}
              placeholder="Min ₹"
              inputMode="decimal"
              className="w-24"
              aria-label="Minimum amount"
            />
            <Input
              value={maxAmount}
              onChange={(event) => { setMaxAmount(event.target.value.replace(/[^\d.]/g, "")); setPage(1); }}
              placeholder="Max ₹"
              inputMode="decimal"
              className="w-24"
              aria-label="Maximum amount"
            />
            {activeFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSearch(""); setRisk(""); setStatus(""); setMinAmount(""); setMaxAmount(""); setPage(1); }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="p-4"><TableSkeleton rows={8} /></div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-rose-300">{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
          </div>
        ) : !data?.items.length ? (
          <EmptyState
            icon={SearchX}
            title="No transactions match"
            description="Broaden the filters or search for a different customer, account or reference."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Customer</th>
                    <th>Counterparty</th>
                    <th className="text-right">Amount</th>
                    <th>Risk</th>
                    <th>Status</th>
                    <th>Occurred</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((txn) => (
                    <tr key={txn.id} className="cursor-pointer">
                      <td>
                        <Link href={`/employee/transactions/${txn.id}`} className="font-mono text-[11px] text-sky-300 hover:text-sky-200">
                          {txn.reference}
                        </Link>
                        <div className="mt-0.5 text-[10px] text-slate-600">{txn.channel}</div>
                      </td>
                      <td>
                        <div className="text-xs text-slate-200">{txn.customer?.name ?? "—"}</div>
                        <div className="text-[10px] text-slate-600">{txn.customer?.customer_ref}</div>
                      </td>
                      <td className="max-w-[180px]">
                        <div className="truncate text-xs text-slate-300">{txn.counterparty_name || "—"}</div>
                        <div className="truncate font-mono text-[10px] text-slate-600">{txn.counterparty_account}</div>
                      </td>
                      <td className="text-right text-xs font-semibold text-slate-200">{money(txn.amount)}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <RiskBadge band={txn.risk?.classification} />
                          {txn.risk?.score !== undefined ? (
                            <span className="font-mono text-[10px] text-slate-500">{txn.risk.score.toFixed(1)}</span>
                          ) : null}
                        </div>
                      </td>
                      <td><StatusBadge status={txn.status} /></td>
                      <td className="whitespace-nowrap text-[11px] text-slate-400">{dateTime(txn.occurred_at)}</td>
                      <td className="text-right">
                        <Link href={`/employee/transactions/${txn.id}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-sky-400/30 hover:text-sky-300" aria-label={`Open ${txn.reference}`}>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:flex-row">
              <span className="text-[11px] text-slate-500">
                Showing {(data.page - 1) * data.page_size + 1}–{Math.min(data.page * data.page_size, data.total)} of {data.total}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                <span className="px-2 font-mono text-[11px] text-slate-400">{data.page} / {totalPages}</span>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<div className="p-4"><TableSkeleton rows={8} /></div>}>
      <TransactionsInner />
    </Suspense>
  );
}
