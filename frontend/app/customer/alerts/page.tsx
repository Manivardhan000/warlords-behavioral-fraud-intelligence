"use client";

import { BellRing, CheckCircle2, Clock3, Flag, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { AlertItem, VerificationItem } from "@/lib/types";
import { cn, dateTime, labelize, money, relative } from "@/lib/utils";

export default function CustomerAlertsPage() {
  const { data: alerts, loading, error, refresh } = useApi<{ items: AlertItem[]; total: number }>("/api/customer/alerts");
  const { data: verifications, refresh: refreshVerifications } = useApi<{ items: VerificationItem[] }>("/api/customer/verifications");
  const [verifyTarget, setVerifyTarget] = useState<VerificationItem | null>(null);
  const [approved, setApproved] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<AlertItem | null>(null);
  const [reportReason, setReportReason] = useState("");

  const pending = useMemo(
    () => (verifications?.items ?? []).filter((item) => item.status === "requested"),
    [verifications],
  );
  const history = useMemo(
    () => (verifications?.items ?? []).filter((item) => item.status !== "requested"),
    [verifications],
  );

  const respond = async () => {
    if (!verifyTarget) return;
    setBusy(true);
    try {
      const result = await api.post<{ message: string }>("/api/customer/verifications/respond", {
        verification_id: verifyTarget.id,
        approved,
        note: note.trim(),
      });
      toast.success(approved ? "Confirmation sent" : "Reported as not yours", { description: result.message });
      setVerifyTarget(null);
      setNote("");
      refresh();
      refreshVerifications();
    } catch (err) {
      toast.error("Could not send response", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(false);
    }
  };

  const report = async () => {
    if (!reportTarget) return;
    setBusy(true);
    try {
      const result = await api.post<{ message: string }>("/api/customer/report-unauthorized", {
        transaction_id: reportTarget.id,
        reason: reportReason.trim(),
      });
      toast.success("Report submitted", { description: result.message });
      setReportTarget(null);
      setReportReason("");
      refresh();
      refreshVerifications();
    } catch (err) {
      toast.error("Could not submit report", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !alerts) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{error || "Could not load alerts."}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security"
        title="Security alerts"
        description="Transfers that differ from your usual pattern or need your confirmation. Everything here is private to your account."
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {pending.length ? (
            <div className="panel border-amber-400/25 p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10"><BellRing className="h-4 w-4 text-amber-300" /></span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Confirm your recent transfer</h3>
                  <p className="text-[11px] text-slate-500">We need to know whether you initiated {pending.length === 1 ? "this transfer" : "these transfers"}.</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {pending.map((verification) => (
                  <div key={verification.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-[11px] text-sky-300">{verification.transaction.reference}</div>
                        <div className="mt-0.5 text-sm font-semibold text-slate-100">{money(verification.transaction.amount)}</div>
                      </div>
                      <StatusBadge status={verification.transaction.status} />
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                      Requested {relative(verification.requested_at)}. Only confirm if you recognise this transfer.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="success" onClick={() => { setVerifyTarget(verification); setApproved(true); setNote(""); }}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Yes, I initiated it
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => { setVerifyTarget(verification); setApproved(false); setNote(""); }}>
                        <XCircle className="h-3.5 w-3.5" /> No, this isn't mine
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="panel flex items-center gap-3 border-emerald-400/20 p-4">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
              <div>
                <div className="text-xs font-semibold text-emerald-200">No pending confirmations</div>
                <div className="text-[11px] text-slate-500">We will ask here if a transfer needs your confirmation.</div>
              </div>
            </div>
          )}

          <div className="panel">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Alerts & reviews</h3>
                <p className="mt-0.5 text-xs text-slate-500">Transactions reviewed or held for your security (last 45 days).</p>
              </div>
              <ShieldAlert className="h-4 w-4 text-slate-500" />
            </div>
            {alerts.items.length ? (
              <div className="divide-y divide-white/[0.04]">
                {alerts.items.map((alert) => (
                  <div key={alert.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">{alert.reference}</span>
                          <StatusBadge status={alert.status} />
                          {alert.case_status ? <span className="rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-500">Case {labelize(alert.case_status)}</span> : null}
                        </div>
                        <div className="mt-1 text-xs text-slate-200">{money(alert.amount)} to {alert.recipient}</div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{alert.message}</p>
                        <div className="mt-1 text-[10px] text-slate-600">{dateTime(alert.occurred_at)}</div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        {alert.verification?.status === "requested" ? (
                          <span className="flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300"><Clock3 className="h-3 w-3" /> Confirmation needed</span>
                        ) : null}
                        {alert.status !== "reported" && alert.status !== "rejected" ? (
                          <Button variant="ghost" size="sm" onClick={() => { setReportTarget(alert); setReportReason(""); }} className="text-slate-500 hover:text-rose-300">
                            <Flag className="h-3.5 w-3.5" /> Report
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon={ShieldCheck} title="No alerts" description="Nothing unusual has been detected on your account." />}
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Verification history</h3>
            <p className="mt-0.5 text-xs text-slate-500">Closed requests and your responses.</p>
            {history.length ? (
              <div className="mt-3 space-y-2">
                {history.map((item) => (
                  <div key={item.id} className="rounded-xl border border-white/[0.06] px-3 py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-400">{item.transaction.reference}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-600">
                      <span>{money(item.transaction.amount)}</span>
                      <span>{item.responded_at ? relative(item.responded_at) : relative(item.requested_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-[11px] text-slate-500">No closed verifications yet.</p>}
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Staying safe</div>
            <ul className="mt-2 space-y-2 text-[11px] leading-relaxed text-slate-500">
              <li>Never share OTPs or approve transfers you did not start.</li>
              <li>Confirm only transfers you recognise in full — amount and recipient.</li>
              <li>Report unfamiliar activity immediately; our team reviews it urgently.</li>
            </ul>
          </div>
        </div>
      </div>

      <Dialog
        open={verifyTarget !== null}
        onClose={() => setVerifyTarget(null)}
        title={approved ? "Confirm this transfer" : "Report this transfer as not yours"}
        description={verifyTarget ? `${verifyTarget.transaction.reference} · ${money(verifyTarget.transaction.amount)}` : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setVerifyTarget(null)}>Cancel</Button>
            <Button size="sm" variant={approved ? "success" : "danger"} onClick={respond} disabled={busy}>
              {busy ? "Sending…" : approved ? "Yes, I initiated it" : "No, report it"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className={cn("rounded-xl border px-3.5 py-3 text-[11px] leading-relaxed", approved ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-100/80" : "border-rose-400/20 bg-rose-400/[0.06] text-rose-100/80")}>
            {approved
              ? "You are confirming this transfer was initiated by you. Analysts may still complete a routine review."
              : "You are telling us this transfer was not initiated by you. It stays on hold and our fraud team will review it urgently."}
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Note (optional)</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Anything our team should know?"
              className="input-base min-h-[90px] resize-y"
            />
          </label>
        </div>
      </Dialog>

      <Dialog
        open={reportTarget !== null}
        onClose={() => setReportTarget(null)}
        title="Report an unauthorized transaction"
        description={reportTarget ? `${reportTarget.reference} · ${money(reportTarget.amount)}` : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReportTarget(null)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={report} disabled={busy || reportReason.trim().length < 5}>
              {busy ? "Reporting…" : "Report transaction"}
            </Button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">What happened?</span>
          <textarea
            value={reportReason}
            onChange={(event) => setReportReason(event.target.value)}
            rows={4}
            maxLength={500}
            placeholder="I did not initiate this transfer…"
            className="input-base min-h-[110px] resize-y"
          />
        </label>
      </Dialog>
    </div>
  );
}
