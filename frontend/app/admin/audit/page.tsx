"use client";

import { ChevronDown, Search, ScrollText, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { Paginated } from "@/lib/types";
import { dateTime } from "@/lib/utils";

interface AuditRow {
  id: number;
  actor: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  ip_address: string | null;
  created_at: string;
}

export default function AuditPage() {
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [entity, setEntity] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AuditRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const path = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), page_size: "25" });
    if (action.trim()) params.set("action", action.trim());
    if (actor.trim()) params.set("actor", actor.trim());
    if (entity) params.set("entity_type", entity);
    return `/api/admin/audit?${params.toString()}`;
  }, [action, actor, entity, page]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      api
        .get<Paginated<AuditRow>>(path)
        .then((result) => {
          if (!cancelled) setData(result);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load audit trail.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Accountability"
        title="Audit trail"
        description="Every privileged action and case decision is attributed to an actor, timestamped and stored with before/after context."
      />

      <div className="panel overflow-hidden">
        <div className="grid gap-3 border-b border-white/[0.06] p-4 sm:grid-cols-[1fr_170px_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
            <Input value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder="Filter by action (e.g. case.review)" className="h-9 pl-9 text-xs" />
          </div>
          <Input value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); }} placeholder="Actor username" className="h-9 text-xs" />
          <Select value={entity} onChange={(event) => { setEntity(event.target.value); setPage(1); }} className="h-9 text-xs">
            <option value="">All entities</option>
            <option value="fraud_case">Fraud case</option>
            <option value="transaction">Transaction</option>
            <option value="user">User</option>
            <option value="risk_policy">Risk policy</option>
            <option value="verification">Verification</option>
          </Select>
        </div>

        {loading ? (
          <div className="p-4"><TableSkeleton rows={8} /></div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-rose-300">{error}</div>
        ) : !data?.items.length ? (
          <EmptyState icon={ScrollText} title="No audit events match" description="Try clearing the filters or widening the search." />
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {data.items.map((row) => {
              const open = expanded === row.id;
              return (
                <div key={row.id}>
                  <button onClick={() => setExpanded(open ? null : row.id)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition hover:bg-white/[0.02]">
                    <div className="hidden w-28 shrink-0 sm:block">
                      <div className="font-mono text-[10px] text-slate-500">{dateTime(row.created_at)}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-sky-300">{row.action}</span>
                        <Badge tone="border-white/10 text-slate-400">{row.entity_type}</Badge>
                        <span className="text-[10px] text-slate-600">{row.entity_id}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{row.actor} · {row.actor_role}{row.reason ? ` · ${row.reason}` : ""}</div>
                    </div>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-600 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open ? (
                    <div className="grid gap-3 bg-black/20 px-4 pb-4 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-600">Before</div>
                        <pre className="max-h-48 overflow-auto rounded-lg border border-white/[0.05] bg-black/30 p-3 font-mono text-[10px] leading-relaxed text-slate-500">
                          {row.before ? JSON.stringify(row.before, null, 2) : "—"}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-600">After</div>
                        <pre className="max-h-48 overflow-auto rounded-lg border border-white/[0.05] bg-black/30 p-3 font-mono text-[10px] leading-relaxed text-slate-500">
                          {row.after ? JSON.stringify(row.after, null, 2) : "—"}
                        </pre>
                      </div>
                      <div className="sm:col-span-2 text-[10px] text-slate-600">Source IP: {row.ip_address || "not recorded"}</div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-3 text-[11px] text-slate-500">
          <span>{data?.total ?? 0} events · page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      </div>

      <div className="panel flex items-start gap-3 p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
        <p className="text-[11px] leading-relaxed text-slate-500">
          This proof of concept stores audit records in the application database. Production deployments
          should ship audit events to append-only storage with retention controls.
        </p>
      </div>
    </div>
  );
}
