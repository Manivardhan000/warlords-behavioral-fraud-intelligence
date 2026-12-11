"use client";

import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Bot,
  CircleAlert,
  FilePlus2,
  Fingerprint,
  Gauge,
  GitBranch,
  History,
  Landmark,
  RefreshCw,
  ShieldAlert,
  Users2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AgentPipeline } from "@/components/ai/agent-pipeline";
import { NetworkGraph } from "@/components/network/network-graph";
import { RiskGauge } from "@/components/risk/risk-gauge";
import { RiskBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { TransactionDetail } from "@/lib/types";
import { cn, dateTime, labelize, money, percent, relative } from "@/lib/utils";

const FEATURE_ORDER = ["frequency", "amount", "count", "cumulative", "beneficiary", "time"];

type Tab = "evidence" | "agents" | "network" | "history";

export default function TransactionDetailPage({ params }: { params: { id: string } }) {
  const { data, loading, error, refresh } = useApi<TransactionDetail>(`/api/employee/transactions/${params.id}`);
  const [tab, setTab] = useState<Tab>("evidence");
  const [busy, setBusy] = useState<string | null>(null);

  const runInvestigation = async () => {
    setBusy("investigate");
    try {
      await api.post(`/api/ai/investigate/${params.id}?force=true`);
      toast.success("Investigation re-run", { description: "The five-agent pipeline re-evaluated this transaction." });
      refresh();
    } catch (err) {
      toast.error("Investigation failed", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(null);
    }
  };

  const createCase = async () => {
    setBusy("case");
    try {
      const result = await api.post<{ case_ref: string }>("/api/employee/cases", {
        transaction_id: Number(params.id),
        reason: "Manual review opened from transaction workspace",
      });
      toast.success(`Case ${result.case_ref} opened`);
      refresh();
    } catch (err) {
      toast.error("Could not open case", { description: err instanceof ApiError ? err.message : "Please retry." });
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-10 text-center">
        <CircleAlert className="mx-auto h-8 w-8 text-rose-400" />
        <p className="mt-3 text-sm text-rose-300">{error || "Transaction not found."}</p>
        <Link href="/employee/transactions" className="mt-4 inline-block text-xs text-sky-300 underline">Back to transactions</Link>
      </div>
    );
  }

  const { transaction, customer, assessment, baseline, case: fraudCase, agents, network, customer_history } = data;
  const features = assessment
    ? FEATURE_ORDER.map((key) => assessment.feature_scores?.[key]).filter(Boolean)
    : [];
  const ruleEvidence = assessment?.explanations?.filter((item) => item.code.startsWith("rule.") && item.contribution > 0) ?? [];

  const tabs: Array<{ key: Tab; label: string; icon: typeof Activity; count?: number }> = [
    { key: "evidence", label: "Evidence", icon: Gauge, count: assessment?.evidence?.length },
    { key: "agents", label: "Agents", icon: Bot, count: agents.length },
    { key: "network", label: "Network", icon: GitBranch, count: network.graph?.nodes?.length },
    { key: "history", label: "History", icon: History, count: customer_history.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/employee/transactions" className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 transition hover:text-slate-300">
            <ArrowLeft className="h-3 w-3" /> All transactions
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">{transaction.reference}</h1>
            <RiskBadge band={assessment?.classification ?? transaction.risk?.classification} />
            <StatusBadge status={transaction.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {dateTime(transaction.occurred_at)} · {labelize(transaction.channel)} · {customer.name} ({customer.customer_ref})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={runInvestigation} disabled={busy !== null}>
            <RefreshCw className={cn("h-3.5 w-3.5", busy === "investigate" && "animate-spin")} />
            {busy === "investigate" ? "Running pipeline…" : "Re-run investigation"}
          </Button>
          {fraudCase ? (
            <Link
              href={`/employee/cases/${fraudCase.id}`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-sky-400/25 bg-sky-400/10 px-3.5 text-xs font-medium text-sky-200 transition hover:bg-sky-400/20"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Case {fraudCase.case_ref}
            </Link>
          ) : (
            <Button size="sm" onClick={createCase} disabled={busy !== null}>
              <FilePlus2 className="h-3.5 w-3.5" />
              {busy === "case" ? "Opening…" : "Open case"}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Transfer</div>
                <div className="mt-1.5 font-display text-3xl font-semibold text-slate-50">{money(transaction.amount)}</div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2">
                <Landmark className="h-5 w-5 text-sky-300" />
              </div>
            </div>
            <div className="mt-4 space-y-2.5 text-[11px]">
              <Row label="From" value={`${customer.name} · ${customer.account.account_number}`} />
              <Row label="To" value={transaction.counterparty_name || "—"} />
              <Row label="Beneficiary account" value={transaction.counterparty_account || "—"} mono />
              <Row label="Channel" value={labelize(transaction.channel)} />
              <Row label="Device" value={transaction.device_id || "—"} mono />
              <Row label="IP" value={transaction.ip_address || "—"} mono />
            </div>
            {data.beneficiary ? (
              <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Beneficiary trust</div>
                  <div className="mt-0.5 text-xs text-slate-200">{data.beneficiary.name}</div>
                </div>
                <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase", data.beneficiary.trust_level === "trusted" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : "border-amber-400/25 bg-amber-400/10 text-amber-300")}>
                  {data.beneficiary.trust_level}
                </span>
              </div>
            ) : null}
          </div>

          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Risk assessment</span>
              <span className="font-mono text-[10px] text-slate-500">engine {assessment ? "4.0" : "—"}</span>
            </div>
            {assessment ? (
              <>
                <div className="mt-2 flex justify-center">
                  <RiskGauge score={assessment.risk_score} band={assessment.classification} size={230} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Mini label="ML anomaly" value={assessment.ml_score === null ? "—" : `${assessment.ml_score.toFixed(2)}`} tone={assessment.ml_anomaly ? "warn" : "ok"} />
                  <Mini label="Network" value={`${assessment.network_score.toFixed(0)}/100`} tone={assessment.network_score >= 35 ? "warn" : "ok"} />
                  <Mini label="Confidence" value={percent(assessment.confidence)} />
                  <Mini label="Data quality" value={labelize(assessment.data_quality)} />
                </div>
                <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Customer baseline</div>
                  <div className="mt-2 grid grid-cols-2 gap-y-1.5 text-[11px]">
                    <span className="text-slate-500">Median transfer</span><span className="text-right font-mono text-slate-300">{money(baseline.median_amount)}</span>
                    <span className="text-slate-500">p95 transfer</span><span className="text-right font-mono text-slate-300">{money(baseline.p95_amount)}</span>
                    <span className="text-slate-500">Samples</span><span className="text-right font-mono text-slate-300">{baseline.sample_size}</span>
                    <span className="text-slate-500">Typical hours</span><span className="text-right font-mono text-slate-300">{baseline.typical_hours?.slice(0, 4).map((hour: number) => `${hour}:00`).join(", ") || "—"}</span>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState icon={Gauge} title="Not assessed yet" description="Run the investigation pipeline to produce an explainable score." />
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel flex flex-wrap gap-1 border-b border-white/[0.06] p-2">
            {tabs.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-xs transition",
                    tab === item.key ? "bg-white/[0.07] text-slate-100" : "text-slate-500 hover:text-slate-300",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" /> {item.label}
                  {item.count !== undefined ? <span className="rounded-full bg-white/[0.07] px-1.5 text-[9px] text-slate-400">{item.count}</span> : null}
                </button>
              );
            })}
          </div>

          {tab === "evidence" ? (
            <div className="space-y-4">
              <div className="panel p-5">
                <h3 className="text-sm font-semibold text-slate-100">Weighted signals</h3>
                <p className="mt-0.5 text-xs text-slate-500">Each signal is normalized against this customer&apos;s own baseline and contributes at most its configured weight.</p>
                <div className="mt-4 space-y-3.5">
                  {features.length ? features.map((feature) => (
                    <div key={feature.key}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-200">{feature.label}</span>
                        <span className="font-mono text-slate-500">
                          {feature.contribution.toFixed(1)} pts · weight {(feature.weight * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
                          style={{ width: `${Math.min(100, feature.normalized * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{feature.evidence}</p>
                    </div>
                  )) : <p className="text-xs text-slate-500">No feature scores recorded.</p>}
                </div>
                {ruleEvidence.length ? (
                  <div className="mt-5 border-t border-white/[0.06] pt-4">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/80">Escalation rules</h4>
                    <div className="mt-2 space-y-2">
                      {ruleEvidence.map((rule) => (
                        <div key={rule.code} className="flex items-start justify-between gap-3 rounded-xl border border-amber-400/15 bg-amber-400/[0.04] px-3 py-2.5">
                          <div>
                            <div className="text-[11px] font-medium text-slate-200">{rule.label}</div>
                            <div className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{rule.detail}</div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-amber-300">+{rule.contribution.toFixed(1)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="panel">
                <div className="border-b border-white/[0.06] px-5 py-4">
                  <h3 className="text-sm font-semibold text-slate-100">Evidence ledger</h3>
                  <p className="mt-0.5 text-xs text-slate-500">Persisted evidence rows linking each contribution to raw and baseline values.</p>
                </div>
                {assessment?.evidence?.length ? (
                  <div className="divide-y divide-white/[0.04]">
                    {assessment.evidence.map((item) => (
                      <div key={item.id} className="px-5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              item.severity === "critical" ? "bg-rose-400" : item.severity === "warning" ? "bg-amber-400" : "bg-sky-400",
                            )} />
                            <span className="text-[12px] font-medium text-slate-200">{item.label}</span>
                            <span className="font-mono text-[9px] text-slate-600">{item.code}</span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">{item.contribution.toFixed(1)} pts</span>
                        </div>
                        <p className="mt-1 pl-3.5 text-[11px] leading-relaxed text-slate-500">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={Fingerprint} title="No evidence rows" description="Re-run the investigation to generate the evidence ledger." />
                )}
              </div>
            </div>
          ) : null}

          {tab === "agents" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="panel p-5">
                <h3 className="text-sm font-semibold text-slate-100">Five-agent pipeline</h3>
                <p className="mt-0.5 mb-4 text-xs text-slate-500">Sequential orchestration with retries, dedupe and deterministic fallback.</p>
                <AgentPipeline executions={agents} />
              </div>
              <div className="space-y-4">
                <div className="panel p-5">
                  <h3 className="text-sm font-semibold text-slate-100">Investigation findings</h3>
                  <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-black/25 p-3 font-mono text-[10px] leading-relaxed text-slate-500">
                    {JSON.stringify(data.investigation?.findings ?? data.investigation ?? {}, null, 2)}
                  </pre>
                </div>
                <div className="panel p-5">
                  <h3 className="text-sm font-semibold text-slate-100">Decision support</h3>
                  <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-black/25 p-3 font-mono text-[10px] leading-relaxed text-slate-500">
                    {JSON.stringify(data.decision ?? {}, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          ) : null}

          {tab === "network" ? (
            <div className="space-y-4">
              <div className="panel p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">Relationship graph</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Customers, beneficiaries, devices and IPs linked by shared activity.</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(network.flags ?? {}).filter(([, value]) => value).slice(0, 4).map(([key]) => (
                      <span key={key} className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-200">{labelize(key)}</span>
                    ))}
                  </div>
                </div>
                <div className="mt-4">
                  <NetworkGraph nodes={network.graph?.nodes ?? []} edges={network.graph?.edges ?? []} height={420} />
                </div>
              </div>
              {network.mule_beneficiary ? (
                <div className="panel border-amber-400/20 p-4 text-xs text-amber-200/90">
                  <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4" /> Mule beneficiary signal</div>
                  <pre className="mt-2 overflow-auto rounded-lg bg-black/20 p-3 font-mono text-[10px] text-amber-100/70">{JSON.stringify(network.mule_beneficiary, null, 2)}</pre>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === "history" ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
              <div className="panel">
                <div className="border-b border-white/[0.06] px-5 py-4">
                  <h3 className="text-sm font-semibold text-slate-100">Recent account activity</h3>
                  <p className="mt-0.5 text-xs text-slate-500">Last 40 debits from {customer.account.account_number}.</p>
                </div>
                {customer_history.length ? (
                  <div className="divide-y divide-white/[0.04]">
                    {customer_history.map((item) => (
                      <div key={item.id} className="flex items-center justify-between px-5 py-2.5">
                        <div>
                          <div className="text-xs text-slate-300">{item.counterparty_name}</div>
                          <div className="text-[10px] text-slate-600">{relative(item.occurred_at)} · {dateTime(item.occurred_at)}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-medium text-slate-200">{money(item.amount)}</span>
                          <StatusBadge status={item.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={History} title="No prior activity" description="This account has no earlier debits on record." />
                )}
              </div>
              <div className="space-y-4">
                <div className="panel p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Users2 className="h-4 w-4 text-sky-300" /> Customer</div>
                  <div className="mt-3 space-y-2 text-[11px]">
                    <Row label="Name" value={customer.name} />
                    <Row label="Ref" value={customer.customer_ref} mono />
                    <Row label="Segment" value={labelize(customer.segment)} />
                    <Row label="City" value={customer.city} />
                    <Row label="Occupation" value={customer.occupation} />
                    <Row label="Account" value={customer.account.account_number} mono />
                    <Row label="Balance" value={money(customer.account.balance)} />
                  </div>
                  <Link href={`/employee/customers/${customer.id}`} className="mt-4 inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200">
                    Open customer profile <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="panel p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><BadgeCheck className="h-4 w-4 text-violet-300" /> Prior cases</div>
                  {data.customer_cases.length ? (
                    <div className="mt-3 space-y-2">
                      {data.customer_cases.slice(0, 6).map((item) => (
                        <Link key={item.id} href={`/employee/cases/${item.id}`} className="flex items-center justify-between rounded-lg border border-white/[0.06] px-2.5 py-2 text-[11px] transition hover:bg-white/[0.04]">
                          <span className="font-mono text-sky-300">{item.case_ref}</span>
                          <StatusBadge status={item.status} />
                        </Link>
                      ))}
                    </div>
                  ) : <p className="mt-3 text-[11px] text-slate-500">No prior cases for this customer.</p>}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className={cn("truncate text-right text-slate-300", mono && "font-mono text-[10px]")}>{value}</span>
    </div>
  );
}

function Mini({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "ok" | "warn" | "neutral" }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div>
      <div className={cn("mt-0.5 text-xs font-semibold", tone === "warn" ? "text-amber-300" : tone === "ok" ? "text-emerald-300" : "text-slate-200")}>{value}</div>
    </div>
  );
}
