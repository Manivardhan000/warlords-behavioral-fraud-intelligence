"use client";

import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  FileText,
  Lock,
  MessageSquarePlus,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AgentPipeline } from "@/components/ai/agent-pipeline";
import { RiskGauge } from "@/components/risk/risk-gauge";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { CaseDetail, Me } from "@/lib/types";
import { cn, dateTime, labelize, money, relative } from "@/lib/utils";

type Action = "assign" | "note" | "verify" | "escalate" | "review" | null;

export default function CaseDetailPage({ params }: { params: { id: string } }) {
  const { data, loading, error, refresh } = useApi<CaseDetail>(`/api/employee/cases/${params.id}`);
  const { data: me } = useApi<Me>("/api/auth/me");
  const [action, setAction] = useState<Action>(null);
  const [reviewDecision, setReviewDecision] = useState<"allow" | "reject">("allow");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const openAction = (next: Action) => {
    setText("");
    setReviewDecision("allow");
    setAction(next);
  };

  const submit = async () => {
    if (!data) return;
    const id = data.case.id;
    setBusy(true);
    try {
      if (action === "assign") {
        if (!me) throw new ApiError("Session not ready", 400);
        await api.post(`/api/employee/cases/${id}/assign`, { employee_id: me.id });
        toast.success("Case assigned to you");
      } else if (action === "note") {
        await api.post(`/api/employee/cases/${id}/notes`, { note: text.trim() });
        toast.success("Investigation note added");
      } else if (action === "verify") {
        await api.post(`/api/employee/cases/${id}/request-verification`, { reason: text.trim() });
        toast.success("Verification requested", { description: "The customer will see this in their security alerts." });
      } else if (action === "escalate") {
        await api.post(`/api/employee/cases/${id}/escalate`, { reason: text.trim() });
        toast.success("Case escalated to critical");
      } else if (action === "review") {
        await api.post(`/api/employee/cases/${id}/review`, { decision: reviewDecision, reason: text.trim() });
        toast.success(reviewDecision === "allow" ? "Transfer allowed" : "Transfer rejected and blocked", {
          description: "Balance and transaction status updated atomically.",
        });
      }
      setAction(null);
      refresh();
    } catch (err) {
      toast.error("Action failed", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-10 text-center">
        <CircleAlert className="mx-auto h-8 w-8 text-rose-400" />
        <p className="mt-3 text-sm text-rose-300">{error || "Case not found."}</p>
        <Link href="/employee/cases" className="mt-4 inline-block text-xs text-sky-300 underline">Back to cases</Link>
      </div>
    );
  }

  const { case: fraudCase, customer, assessment, notes, verifications, assignments, agents, assignee } = data;
  const resolved = fraudCase.status === "resolved";
  const pendingVerification = verifications.find((item) => item.status === "requested");
  const canSubmit = action === "assign" || (text.trim().length >= 3);

  const actionMeta: Record<Exclude<Action, null>, { title: string; description: string; placeholder: string; confirm: string }> = {
    assign: { title: "Assign this case", description: "The case will be assigned to you and move to in-review.", placeholder: "", confirm: "Assign to me" },
    note: { title: "Add investigation note", description: "Notes are immutable and audit-logged with your identity.", placeholder: "What did you verify? Reference evidence codes where possible…", confirm: "Save note" },
    verify: { title: "Request customer verification", description: "Ask the customer to confirm whether they initiated this transfer.", placeholder: "Reason shown to the customer (optional)…", confirm: "Send request" },
    escalate: { title: "Escalate case", description: "Escalating marks the case critical for senior review.", placeholder: "Why does this need escalation?", confirm: "Escalate" },
    review: { title: reviewDecision === "allow" ? "Allow transfer" : "Reject transfer", description: reviewDecision === "allow" ? "The held amount will complete and the customer is notified." : "The transfer is blocked and the held amount is returned to the customer balance.", placeholder: "Decision rationale (audited)…", confirm: reviewDecision === "allow" ? "Allow transfer" : "Reject transfer" },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/employee/cases" className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 transition hover:text-slate-300">
            <ArrowLeft className="h-3 w-3" /> All cases
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">{fraudCase.case_ref}</h1>
            <StatusBadge status={fraudCase.status} />
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider", fraudCase.priority === "critical" ? "border-rose-400/30 bg-rose-400/10 text-rose-300" : fraudCase.priority === "high" ? "border-orange-400/30 bg-orange-400/10 text-orange-300" : "border-slate-400/25 bg-slate-400/10 text-slate-300")}>
              {fraudCase.priority} priority
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Opened {dateTime(fraudCase.created_at)} · {assignee?.name ?? fraudCase.assignee ?? "Unassigned"} · source {labelize(fraudCase.source)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => openAction("assign")} disabled={resolved}><UserPlus className="h-3.5 w-3.5" /> Assign to me</Button>
          <Button variant="outline" size="sm" onClick={() => openAction("note")}><MessageSquarePlus className="h-3.5 w-3.5" /> Add note</Button>
          <Button variant="outline" size="sm" onClick={() => openAction("verify")} disabled={resolved || Boolean(pendingVerification)}><BellRing className="h-3.5 w-3.5" /> Request verification</Button>
          <Button variant="outline" size="sm" onClick={() => openAction("escalate")} disabled={resolved || fraudCase.status === "escalated"}><ShieldAlert className="h-3.5 w-3.5" /> Escalate</Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Linked transaction</div>
                <Link href={`/employee/transactions/${fraudCase.transaction_id}`} className="mt-1.5 inline-flex items-center gap-2 text-lg font-semibold text-slate-100 hover:text-sky-200">
                  {fraudCase.transaction?.reference ?? `TXN-${fraudCase.transaction_id}`}
                </Link>
                <div className="mt-1 text-xs text-slate-400">
                  {money(fraudCase.transaction?.amount ?? 0)} · {fraudCase.transaction?.counterparty_name || "—"} · {labelize(fraudCase.transaction?.status)}
                </div>
                <div className="mt-1 text-[11px] text-slate-600">{customer.name} · {customer.customer_ref} · {customer.city} · {labelize(customer.segment)}</div>
              </div>
              <Link href={`/employee/customers/${customer.id}`} className="rounded-xl border border-white/10 px-3 py-2 text-[11px] text-slate-300 transition hover:bg-white/[0.05]">
                Customer profile
              </Link>
            </div>
            {fraudCase.customer_facing_reason ? (
              <div className="mt-4 rounded-xl border border-sky-400/15 bg-sky-400/[0.05] px-3.5 py-3">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-sky-300/80"><Lock className="h-3 w-3" /> Customer-visible message</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{fraudCase.customer_facing_reason}</p>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-5">
              <h3 className="text-sm font-semibold text-slate-100">Risk assessment</h3>
              {assessment ? (
                <>
                  <div className="mt-2 flex justify-center">
                    <RiskGauge score={assessment.risk_score} band={assessment.classification} size={220} />
                  </div>
                  <div className="mt-2 space-y-1.5 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-500">Network score</span><span className="font-mono text-slate-300">{assessment.network_score.toFixed(0)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">ML score</span><span className="font-mono text-slate-300">{assessment.ml_score === null ? "—" : assessment.ml_score.toFixed(3)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Confidence</span><span className="font-mono text-slate-300">{(assessment.confidence * 100).toFixed(0)}%</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Data quality</span><span className="text-slate-300">{labelize(assessment.data_quality)}</span></div>
                  </div>
                </>
              ) : <EmptyState icon={ShieldCheck} title="No assessment" description="This case has no stored risk assessment." />}
            </div>

            <div className="panel p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Verifications</h3>
                <BellRing className="h-4 w-4 text-slate-500" />
              </div>
              {verifications.length ? (
                <div className="mt-3 space-y-2">
                  {verifications.map((item) => (
                    <div key={item.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                      <div className="flex items-center justify-between">
                        <StatusBadge status={item.status} />
                        <span className="text-[10px] text-slate-600">{relative(item.requested_at)}</span>
                      </div>
                      <div className="mt-1.5 text-[11px] text-slate-400">
                        {item.customer_response ? `Customer: ${labelize(item.customer_response)}` : "Awaiting customer response"}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState icon={BellRing} title="No verification requested" description="Ask the customer to confirm this transfer from their security alerts." />
              )}
              {fraudCase.status === "awaiting_customer" && !resolved ? (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/[0.05] px-3 py-2.5 text-[11px] text-amber-200/80">
                  <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Waiting on the customer. You can still decide the case manually.
                </div>
              ) : null}
            </div>
          </div>

          <div className="panel">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Investigation timeline</h3>
                <p className="mt-0.5 text-xs text-slate-500">Notes, assignments and customer responses in chronological order.</p>
              </div>
              <ClipboardList className="h-4 w-4 text-slate-500" />
            </div>
            <div className="px-5 py-4">
              {notes.length ? (
                <div className="relative space-y-3 border-l border-white/[0.08] pl-5">
                  {[...notes].reverse().map((note) => (
                    <div key={note.id} className="relative">
                      <span className="absolute -left-[26px] top-1.5 h-2 w-2 rounded-full bg-sky-400/80 ring-4 ring-slate-950" />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-200">{note.author}</span>
                        <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-500">{note.author_role}</span>
                        <span className="text-[10px] text-slate-600">{dateTime(note.created_at)}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{note.note}</p>
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon={FileText} title="No notes yet" description="Document the evidence you reviewed before deciding." />}
              {assignments.length ? (
                <div className="mt-4 border-t border-white/[0.06] pt-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-600">Assignment history</div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {assignments.map((assignment) => (
                      <span key={assignment.id} className={cn("rounded-full border px-2 py-0.5 text-[10px]", assignment.active ? "border-sky-400/25 bg-sky-400/10 text-sky-200" : "border-white/10 text-slate-500")}>
                        {assignment.employee} · {relative(assignment.assigned_at)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Agent executions</h3>
            <p className="mt-0.5 mb-4 text-xs text-slate-500">Latest run across the five-agent pipeline for this transaction.</p>
            <AgentPipeline executions={agents} />
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Decision</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Allow completes the held amount. Reject blocks it and returns funds to the customer balance. Both actions resolve the case and are audit-logged.
            </p>
            {resolved ? (
              <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-3.5 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Resolved · {labelize(fraudCase.resolution)}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{fraudCase.resolution_reason}</p>
                <p className="mt-1 text-[10px] text-slate-600">{fraudCase.resolved_at ? dateTime(fraudCase.resolved_at) : ""}</p>
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                <Button className="w-full" onClick={() => { setReviewDecision("allow"); openAction("review"); }}>
                  <ShieldCheck className="h-4 w-4" /> Allow transfer
                </Button>
                <Button variant="danger" className="w-full" onClick={() => { setReviewDecision("reject"); openAction("review"); }}>
                  <XCircle className="h-4 w-4" /> Reject &amp; block
                </Button>
                <Button variant="outline" className="w-full" onClick={() => openAction("escalate")} disabled={fraudCase.status === "escalated"}>
                  <ShieldAlert className="h-4 w-4" /> Escalate to critical
                </Button>
              </div>
            )}
          </div>

          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Case facts</h3>
            <div className="mt-3 space-y-2 text-[11px]">
              <Fact label="Case ref" value={fraudCase.case_ref} mono />
              <Fact label="Customer" value={`${customer.name} (${customer.customer_ref})`} />
              <Fact label="Risk score" value={fraudCase.risk_score.toFixed(1)} mono />
              <Fact label="Priority" value={labelize(fraudCase.priority)} />
              <Fact label="Status" value={labelize(fraudCase.status)} />
              <Fact label="Opened" value={dateTime(fraudCase.created_at)} />
              <Fact label="Updated" value={relative(fraudCase.updated_at)} />
              <Fact label="Transaction" value={money(fraudCase.transaction?.amount ?? 0)} />
            </div>
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><FileText className="h-4 w-4 text-violet-300" /> Notes on file</div>
            <div className="mt-2 text-3xl font-semibold text-slate-100">{notes.length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-600">Investigation notes</div>
            <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => openAction("note")}>
              <MessageSquarePlus className="h-3.5 w-3.5" /> Add note
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={action !== null}
        onClose={() => setAction(null)}
        title={action ? actionMeta[action].title : ""}
        description={action ? actionMeta[action].description : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAction(null)}>Cancel</Button>
            <Button size="sm" onClick={submit} disabled={busy || (action !== "assign" && !canSubmit)}>
              {busy ? "Working…" : action ? actionMeta[action].confirm : ""}
            </Button>
          </>
        }
      >
        {action === "review" ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setReviewDecision("allow")}
                className={cn("rounded-xl border px-3 py-3 text-left text-xs transition", reviewDecision === "allow" ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200" : "border-white/10 text-slate-400 hover:border-white/20")}
              >
                <ShieldCheck className="mb-1 h-4 w-4" /> Allow transfer
              </button>
              <button
                onClick={() => setReviewDecision("reject")}
                className={cn("rounded-xl border px-3 py-3 text-left text-xs transition", reviewDecision === "reject" ? "border-rose-400/35 bg-rose-400/10 text-rose-200" : "border-white/10 text-slate-400 hover:border-white/20")}
              >
                <XCircle className="mb-1 h-4 w-4" /> Reject &amp; block
              </button>
            </div>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={actionMeta.review.placeholder}
              rows={4}
              className="input-base min-h-[110px] resize-y"
            />
          </div>
        ) : action === "assign" ? (
          <p className="text-xs leading-relaxed text-slate-400">
            You will become the active assignee for <span className="font-mono text-sky-300">{fraudCase.case_ref}</span>. Previous assignments remain in the audit trail.
          </p>
        ) : (
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={action ? actionMeta[action].placeholder : ""}
            rows={4}
            className="input-base min-h-[110px] resize-y"
          />
        )}
      </Dialog>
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
