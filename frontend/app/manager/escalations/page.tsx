"use client";

import { ArrowUpRight, Inbox, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { RiskBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import type { ManagerQueueItem, Paginated } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, labelize, money, relative } from "@/lib/utils";

type Filter = "active" | "resolved" | "all";

const TABS: Array<{ value: Filter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
];

function bandForScore(score: number) {
  if (score >= 90) return "critical";
  if (score >= 70) return "high";
  if (score >= 45) return "medium";
  return "low";
}

export default function ManagerEscalationsPage() {
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const query = `/api/manager/escalations?status=${filter}&page=${page}&page_size=15`;
  const { data, loading, error, refresh } = useApi<Paginated<ManagerQueueItem>>(query, [filter]);

  const items = useMemo(() => {
    const rows = data?.items ?? [];
    if (!search.trim()) return rows;
    const term = search.trim().toLowerCase();
    return rows.filter((item) =>
      [item.case_ref, item.customer?.name, item.transaction?.reference, item.escalation.reason]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [data, search]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Escalation desk"
        title="Escalated cases"
        description="Every case your analysts sent for a senior decision, with the amount, the risk band and the reason it was escalated."
      />

      <div className="panel">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter by case ref, customer, transaction or reason…"
              className="pl-10"
              aria-label="Filter escalations"
            />
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.02] p-1">
            {TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => {
                  setFilter(tab.value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition",
                  filter === tab.value
                    ? "bg-amber-400/15 text-amber-200"
                    : "text-slate-400 hover:text-slate-200",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <div className="p-4">
            <TableSkeleton />
          </div>
        ) : error && !data ? (
          <div className="p-8 text-center">
            <p className="text-sm text-rose-200">{error}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={refresh}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={filter === "active" ? "Nothing waiting" : "No escalations here"}
            description={
              filter === "active"
                ? "There are no open escalations. Analysts will send cases here when they need a senior decision."
                : "No escalations match this filter yet."
            }
          />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/manager/escalations/${item.id}`}
                  className="group grid gap-3 px-4 py-4 transition hover:bg-white/[0.02] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto_auto] sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400">{item.case_ref}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="mt-1 truncate text-sm font-medium text-slate-100">
                      {item.customer?.name ?? "Customer"}
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                      {item.escalation.reason ?? "No reason recorded"}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-sm text-slate-200">{money(item.transaction?.amount)}</div>
                    <div className="mt-0.5 text-[10px] text-slate-600">
                      {item.transaction?.counterparty_name ?? "Beneficiary"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                    <RiskBadge band={bandForScore(item.risk_score)} />
                    <span className="text-[10px] text-slate-600 sm:mt-1">
                      {item.escalation.escalated_at ? relative(item.escalation.escalated_at) : labelize(item.status)}
                    </span>
                  </div>
                  <span className="flex items-center gap-1 text-[11px] font-medium text-amber-300 transition group-hover:translate-x-0.5 sm:justify-end">
                    Review
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {data && data.total > data.page_size ? (
          <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-3 text-xs text-slate-500">
            <span>
              Page {page} of {totalPages} · {data.total} total
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
