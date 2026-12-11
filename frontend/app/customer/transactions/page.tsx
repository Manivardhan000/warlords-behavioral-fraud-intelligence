"use client";

import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Flag, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Paginated, Transaction } from "@/lib/types";
import { cn, dateTime, money } from "@/lib/utils";

export default function CustomerActivityPage() {
  const [page, setPage] = useState(1);
  const { data, loading, error, refresh } = useApi<Paginated<Transaction>>(`/api/customer/transactions?page=${page}&page_size=12`, [page]);
  const [reporting, setReporting] = useState<Transaction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  const submitReport = async () => {
    if (!reporting) return;
    setBusy(true);
    try {
      const result = await api.post<{ message: string; case_ref: string }>("/api/customer/report-unauthorized", {
        transaction_id: reporting.id,
        reason: reason.trim(),
      });
      toast.success("Report submitted", { description: result.message });
      setReporting(null);
      setReason("");
      refresh();
    } catch (err) {
      toast.error("Could not submit report", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Activity"
        title="Transactions"
        description="Every transfer on your account with its current status. If something looks unfamiliar, report it and our team will review it urgently."
      />

      <div className="panel">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Account activity</h3>
            <p className="mt-0.5 text-xs text-slate-500">{data?.total ?? 0} transactions</p>
          </div>
          <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2.5 py-1 text-[10px] text-emerald-300">
            <ShieldAlert className="h-3 w-3" /> Monitored for your security
          </span>
        </div>

        {loading ? (
          <div className="p-4"><TableSkeleton rows={7} /></div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-rose-300">{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
          </div>
        ) : !data?.items.length ? (
          <EmptyState icon={ArrowDownLeft} title="No transactions yet" description="Your transfers will appear here." />
        ) : (
          <>
            <div className="divide-y divide-white/[0.04]">
              {data.items.map((txn) => (
                <div key={txn.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <span className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
                    txn.direction === "credit" ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300" : "border-sky-400/20 bg-sky-400/[0.07] text-sky-300",
                  )}>
                    {txn.direction === "credit" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-200">{txn.counterparty_name || txn.description}</span>
                      {txn.under_review ? <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-300">Under review</span> : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                      <span className="font-mono">{txn.reference}</span>
                      <span className="text-slate-700">·</span>
                      <span>{dateTime(txn.occurred_at)}</span>
                      <span className="text-slate-700">·</span>
                      <span className="capitalize">{txn.channel}</span>
                    </div>
                    {txn.security_note ? (
                      <div className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-200/80">
                        <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" /> {txn.security_note}
                      </div>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <div className={cn("text-sm font-semibold", txn.direction === "credit" ? "text-emerald-300" : "text-slate-100")}>
                      {txn.direction === "credit" ? "+" : "−"}{money(txn.amount)}
                    </div>
                    <div className="mt-1 flex items-center justify-end gap-1.5">
                      <StatusBadge status={txn.status} />
                    </div>
                  </div>
                  {txn.direction === "debit" && txn.status !== "reported" && txn.status !== "rejected" ? (
                    <Button variant="ghost" size="sm" onClick={() => { setReporting(txn); setReason(""); }} className="text-slate-500 hover:text-rose-300">
                      <Flag className="h-3.5 w-3.5" /> Report
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-3">
              <span className="text-[11px] text-slate-500">Page {page} of {totalPages}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="h-3.5 w-3.5" /> Previous</Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next <ChevronRight className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          </>
        )}
      </div>

      <Dialog
        open={reporting !== null}
        onClose={() => setReporting(null)}
        title="Report an unauthorized transaction"
        description={reporting ? `${reporting.reference} · ${money(reporting.amount)} to ${reporting.counterparty_name}` : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReporting(null)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={submitReport} disabled={busy || reason.trim().length < 5}>
              {busy ? "Reporting…" : "Report transaction"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-amber-400/15 bg-amber-400/[0.05] px-3.5 py-3 text-[11px] leading-relaxed text-amber-100/80">
            Reporting escalates this transaction to the fraud operations team for urgent review. It does not automatically reverse the transaction.
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">What happened?</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={4}
              maxLength={500}
              placeholder="I did not initiate this transfer…"
              className="input-base min-h-[110px] resize-y"
            />
          </label>
          <div className="text-right text-[10px] text-slate-600">{reason.length}/500</div>
        </div>
      </Dialog>
    </div>
  );
}
