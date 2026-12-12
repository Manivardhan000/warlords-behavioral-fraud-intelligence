"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Gavel,
  Loader2,
  ShieldAlert,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, RiskBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import type { ManagerCaseDetail, ManagerDecisionResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, dateTime, labelize, money, relative, riskTone } from "@/lib/utils";

type Decision = "accept" | "decline" | "investigate";

const DECISION_COPY: Record<
  Decision,
  {
    title: string;
    consequence: string;
    action: string;
    success: string;
    variant: "danger" | "success" | "outline";
    icon: typeof ShieldAlert;
  }
> = {
  accept: {
    title: "Accept escalation",
    consequence:
      "The analyst's concern is upheld. The held transfer is blocked, the amount is returned to the customer's balance and the case is resolved as rejected.",
    action: "Accept & block transfer",
    success: "Escalation accepted — transfer blocked",
    variant: "danger",
    icon: ShieldAlert,
  },
  decline: {
    title: "Decline escalation",
    consequence:
      "The escalation is overruled. The transfer completes and the case is resolved as allowed.",
    action: "Decline & release transfer",
    success: "Escalation declined — transfer released",
    variant: "success",
    icon: CheckCircle2,
  },
  investigate: {
    title: "Investigate yourself",
    consequence:
      "The transfer stays on hold and the case moves to under review, assigned to you. No decision is recorded yet.",
    action: "Start investigating",
    success: "Investigation opened — transfer stays on hold",
    variant: "outline",
    icon: Gavel,
  },
};

export default function ManagerEscalationDetailPage({ params }: { params: { id: string } }) {
  const { data, loading, error, refresh } = useApi<ManagerCaseDetail>(`/api/manager/escalations/${params.id}`);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (loading && !data) return <PageSkeleton />;

  if (error && !data) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-200">{error}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh}>
            Try again
          </Button>
          <Link href="/manager/escalations">
            <Button variant="ghost" size="sm">
              Back to escalations
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const fraudCase = data.case;
  const txn = fraudCase.transaction;
  const why = data.why_flagged;
  const isActive = fraudCase.status === "escalated" || fraudCase.status === "under_review";
  const copy = decision ? DECISION_COPY[decision] : null;
  const score = why.risk_score ?? fraudCase.risk_score;

  const submit = async () => {
    if (!decision) return;
    if (reason.trim().length < 3) {
      setFormError("Add a short reason (at least 3 characters) — it is stored in the audit trail.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await api.post<ManagerDecisionResponse>(`/api/manager/escalations/${params.id}/decision`, {
        decision,
        reason: reason.trim(),
      });
      toast.success(DECISION_COPY[decision].success);
      setDecision(null);
      setReason("");
      refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not record the decision. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/manager/escalations"
        className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 transition hover:text-slate-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to escalations
      </Link>

      <PageHeader
        eyebrow={`Escalation · ${fraudCase.case_ref}`}
        title={data.customer.name}
        description={`${money(txn?.amount)} transfer to ${txn?.counterparty_name ?? "beneficiary"} · escalated by ${
          data.escalation.escalated_by ?? "an analyst"
        }${data.escalation.escalated_at ? ` · ${relative(data.escalation.escalated_at)}` : ""}`}
        actions={<StatusBadge status={fraudCase.status} />}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="border-amber-400/15">
            <CardHeader
              title="Why this was flagged"
              subtitle="The risk engine's own evidence, written in plain words"
              action={<RiskBadge band={why.classification ?? undefined} />}
            />
            <CardBody className="space-y-4">
              <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3.5">
                <div className="flex gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <div>
                    <p className="text-sm font-medium text-amber-100">{why.headline}</p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-200/70">{why.summary}</p>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Combined risk score</span>
                  <span className="font-mono text-slate-300">{Math.round(score)} / 100</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      (why.classification ?? "") === "critical" && "bg-gradient-to-r from-rose-500 to-rose-400",
                      (why.classification ?? "") === "high" && "bg-gradient-to-r from-orange-500 to-amber-400",
                      (why.classification ?? "") === "medium" && "bg-gradient-to-r from-amber-500 to-yellow-400",
                      (why.classification ?? "") === "low" && "bg-gradient-to-r from-emerald-500 to-emerald-400",
                    )}
                    style={{ width: `${Math.min(100, Math.max(4, score))}%` }}
                  />
                </div>
              </div>

              {why.reasons.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No detailed evidence was recorded for this transfer. Review the transaction and case notes.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {why.reasons.map((item, index) => (
                    <li
                      key={`${item.code ?? "reason"}-${index}`}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-200">{item.title}</span>
                        <Badge tone={riskTone[item.severity]}>{labelize(item.severity)}</Badge>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[10px] leading-relaxed text-slate-600">
                This explanation is generated deterministically from the same evidence the analysts see. It is shown
                to bank staff only and never exposes investigation internals to the customer.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Transfer under review" subtitle={txn?.reference} />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-600">Amount</div>
                <div className="mt-1 font-display text-xl font-semibold text-white">{money(txn?.amount)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-600">Transaction status</div>
                <div className="mt-1">
                  <StatusBadge status={txn?.status} />
                </div>
              </div>
              {[
                ["Beneficiary", txn?.counterparty_name],
                ["Beneficiary account", txn?.counterparty_account],
                ["Channel", txn?.channel],
                ["Occurred", txn?.occurred_at ? dateTime(txn.occurred_at) : null],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <div className="text-[10px] uppercase tracking-wider text-slate-600">{label}</div>
                  <div className="mt-1 truncate text-xs text-slate-300">{value ?? "—"}</div>
                </div>
              ))}
              <div className="sm:col-span-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-3">
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <UserRound className="h-3.5 w-3.5 text-slate-500" />
                  {data.customer.name} · {data.customer.customer_ref} · {labelize(data.customer.segment)} ·{" "}
                  {data.customer.city}
                </div>
              </div>
            </CardBody>
          </Card>

          <Card className="border-rose-400/15">
            <CardHeader title="Why the analyst escalated it" subtitle={data.escalation.escalated_by ?? "Analyst"} />
            <CardBody className="space-y-3">
              <p className="text-sm leading-relaxed text-slate-300">
                “{data.escalation.reason ?? "No reason recorded."}”
              </p>
              <div className="flex items-center gap-3 text-[10px] text-slate-600">
                <span className="flex items-center gap-1">
                  <Clock3 className="h-3 w-3" />
                  {dateTime(data.escalation.escalated_at)}
                </span>
                <span>{labelize(data.escalation.escalated_by_role)}</span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Case timeline" subtitle={`${data.notes.length} notes · everything is audit-logged`} />
            <CardBody className="space-y-3">
              {data.notes.length === 0 ? (
                <p className="text-xs text-slate-500">No notes yet.</p>
              ) : (
                data.notes.map((note) => {
                  const escalated = note.note.startsWith("Escalated:");
                  const manager = note.note.startsWith("Manager");
                  return (
                    <div
                      key={note.id}
                      className={cn(
                        "rounded-xl border px-3.5 py-3",
                        escalated
                          ? "border-rose-400/20 bg-rose-400/[0.04]"
                          : manager
                            ? "border-amber-400/20 bg-amber-400/[0.04]"
                            : "border-white/[0.05] bg-white/[0.02]",
                      )}
                    >
                      <div className="flex items-center justify-between gap-3 text-[10px] text-slate-500">
                        <span className="font-medium text-slate-300">
                          {note.author} · {labelize(note.author_role)}
                        </span>
                        <span>{relative(note.created_at)}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{note.note}</p>
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 self-start xl:sticky xl:top-24">
          <Card>
            <CardHeader
              title={isActive ? "Record your decision" : "Decision complete"}
              subtitle={isActive ? "Choose one of three paths" : "This escalation is closed"}
            />
            <CardBody className="space-y-3">
              {isActive ? (
                <>
                  {(Object.keys(DECISION_COPY) as Decision[]).map((key) => {
                    const option = DECISION_COPY[key];
                    const Icon = option.icon;
                    return (
                      <button
                        key={key}
                        onClick={() => {
                          setDecision(key);
                          setReason("");
                          setFormError(null);
                        }}
                        className="group w-full rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-3 text-left transition hover:border-amber-400/25 hover:bg-amber-400/[0.04]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                            <Icon className="h-3.5 w-3.5 text-amber-300" />
                            {option.title}
                          </span>
                          <span className="text-[10px] text-slate-600 transition group-hover:text-amber-300">
                            Choose
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{option.consequence}</p>
                      </button>
                    );
                  })}
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={fraudCase.status} />
                    {fraudCase.resolution ? <Badge>{labelize(fraudCase.resolution)}</Badge> : null}
                  </div>
                  {fraudCase.resolution_reason ? (
                    <p className="text-xs leading-relaxed text-slate-400">
                      Manager reason: {fraudCase.resolution_reason}
                    </p>
                  ) : null}
                  {fraudCase.customer_facing_reason ? (
                    <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-600">
                        What the customer was told
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {fraudCase.customer_facing_reason}
                      </p>
                    </div>
                  ) : null}
                  {fraudCase.resolved_at ? (
                    <p className="text-[10px] text-slate-600">Resolved {dateTime(fraudCase.resolved_at)}</p>
                  ) : null}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Case facts" />
            <CardBody className="space-y-2.5 text-[11px]">
              {[
                ["Status", labelize(fraudCase.status)],
                ["Priority", labelize(fraudCase.priority)],
                ["Risk score", `${Math.round(fraudCase.risk_score)} / 100`],
                ["Assignee", data.assignee?.name ?? "Unassigned"],
                ["Source", labelize(fraudCase.source)],
                ["Created", dateTime(fraudCase.created_at)],
                ["Updated", dateTime(fraudCase.updated_at)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">{label}</span>
                  <span className="text-right text-slate-300">{value}</span>
                </div>
              ))}
            </CardBody>
          </Card>

          {!isActive ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-3.5 py-3 text-[11px] leading-relaxed text-emerald-200/80">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              This escalation has been decided. The decision, reason and audit record are immutable.
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400/70" />
              The transfer stays on hold until you record a decision.
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={decision !== null}
        onClose={() => {
          if (submitting) return;
          setDecision(null);
          setFormError(null);
        }}
        title={copy?.title ?? "Decision"}
        description="Your reason is written to the case note and the audit trail."
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => {
                setDecision(null);
                setFormError(null);
              }}
            >
              Cancel
            </Button>
            <Button variant={copy?.variant ?? "outline"} size="sm" disabled={submitting} onClick={submit}>
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : copy ? <copy.icon className="h-3.5 w-3.5" /> : null}
              {copy?.action ?? "Confirm"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-xs leading-relaxed text-slate-400">
            {copy?.consequence}
          </div>
          <div>
            <Label htmlFor="decision-reason">Reason</Label>
            <Textarea
              id="decision-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Confirmed the beneficiary with the customer by phone; payment is genuine."
              maxLength={1000}
            />
            <FieldError message={formError ?? undefined} />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
