"use client";

import { ArrowUpRight, Search, SearchX, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { EmployeeCustomer, Paginated } from "@/lib/types";
import { cn, labelize, money, relative } from "@/lib/utils";

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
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
    items.set("page", String(page));
    items.set("page_size", "15");
    return `/api/employee/customers?${items.toString()}`;
  }, [debounced, page]);

  const { data, loading, error, refresh } = useApi<Paginated<EmployeeCustomer>>(query);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Book of business"
        title="Customers"
        description="Behavioral baselines, relationship exposure and open cases for every synthetic customer."
      />

      <div className="panel">
        <div className="border-b border-white/[0.06] p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, reference or email…"
              className="pl-9"
              aria-label="Search customers"
            />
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
          <EmptyState icon={search ? SearchX : UsersRound} title={search ? "No customers match" : "No customers"} description="Try a different name or clear the search." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Location</th>
                    <th>Segment</th>
                    <th className="text-right">Baseline median</th>
                    <th>Baseline quality</th>
                    <th className="text-right">Open cases</th>
                    <th>Last activity</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((customer) => (
                    <tr key={customer.id} className="cursor-pointer">
                      <td>
                        <Link href={`/employee/customers/${customer.id}`} className="text-xs font-medium text-slate-200 hover:text-sky-200">{customer.name}</Link>
                        <div className="font-mono text-[10px] text-slate-600">{customer.customer_ref}</div>
                      </td>
                      <td className="text-[11px] text-slate-400">{customer.city || "—"}</td>
                      <td className="text-[11px] text-slate-400">{labelize(customer.segment)}</td>
                      <td className="text-right text-[11px] text-slate-300">{money(customer.median_amount)}</td>
                      <td>
                        <span className={cn(
                          "rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
                          customer.data_quality === "strong" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : customer.data_quality === "limited" ? "border-amber-400/25 bg-amber-400/10 text-amber-300" : "border-slate-400/25 bg-slate-400/10 text-slate-400",
                        )}>
                          {labelize(customer.data_quality)}
                        </span>
                      </td>
                      <td className="text-right">
                        <span className={cn("font-mono text-[11px]", customer.open_cases ? "text-amber-300" : "text-slate-500")}>{customer.open_cases}</span>
                      </td>
                      <td className="whitespace-nowrap text-[11px] text-slate-500">{customer.last_activity ? relative(customer.last_activity) : "—"}</td>
                      <td className="text-right">
                        <Link href={`/employee/customers/${customer.id}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-sky-400/30 hover:text-sky-300" aria-label={`Open ${customer.name}`}>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:flex-row">
              <span className="text-[11px] text-slate-500">{data.total} customers</span>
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
