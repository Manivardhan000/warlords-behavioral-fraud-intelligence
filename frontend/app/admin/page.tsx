"use client";

import {
  Activity,
  ArrowRight,
  BrainCircuit,
  FolderSearch,
  Gauge,
  ScrollText,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { AgentPipeline } from "@/components/ai/agent-pipeline";
import { RiskDonut } from "@/components/charts/risk-donut";
import { VolumeChart } from "@/components/charts/volume-chart";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton, Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { useApi } from "@/lib/use-api";
import type { AdminOverview, AgentsOverview } from "@/lib/types";
import { compactMoney, dateTime, labelize, percent, relative } from "@/lib/utils";

export default function AdminDashboard() {
  const { data, loading, error, refresh } = useApi<AdminOverview>("/api/admin/overview");
  const agents = useApi<AgentsOverview>("/api/ai/agents/status");

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{error || "Overview unavailable."}</p>
        <button onClick={refresh} className="mt-3 text-xs text-sky-300 underline">
          Retry
        </button>
      </div>
    );
  }

  const metrics = data.model.metrics as Record<string, any> | null;
  const failed = data.agents.failures_24h;
  const agentHealth = agents.data?.agents ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform governance"
        title="Command centre"
        description="A live view of people, risk posture, agent health and the audit trail across the synthetic bank."
        actions={
          <>
            <Link href="/admin/policies" className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.06]">
              <Gauge className="h-3.5 w-3.5" /> Tune risk policy
            </Link>
            <Link href="/admin/system" className="inline-flex items-center gap-2 rounded-xl border border-violet-400/25 bg-violet-400/10 px-3.5 py-2 text-xs font-medium text-violet-200 transition hover:bg-violet-400/20">
              <BrainCircuit className="h-3.5 w-3.5" /> AI & model health
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Users" value={data.users.total} hint={`${data.users.active} active · ${data.users.roles.customer ?? 0} customers`} icon={UsersRound} accent="violet" />
        <StatCard label="14-day volume" value={compactMoney(data.transactions.volume_last_14d)} hint={`${data.transactions.total} lifetime transactions`} icon={Wallet} accent="sky" />
        <StatCard label="Open cases" value={data.cases.open} hint={`${data.cases.resolved} resolved`} icon={FolderSearch} accent="amber" />
        <StatCard label="Agent executions" value={data.agents.executions_24h} hint={failed ? `${failed} failures in 24h` : "No failures in 24h"} icon={Activity} accent={failed ? "rose" : "emerald"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel xl:col-span-2">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Volume and flagged activity</h3>
              <p className="mt-0.5 text-xs text-slate-500">Debit volume over the last 14 days with flagged transactions</p>
            </div>
            <div className="flex items-center gap-4 text-[10px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Volume</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Flagged</span>
            </div>
          </div>
          <div className="p-4">
            <VolumeChart data={data.daily} height={270} />
          </div>
        </div>
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Risk distribution</h3>
            <span className="text-[10px] text-slate-500">{data.risk.assessed} assessed</span>
          </div>
          <div className="mt-4">
            <RiskDonut data={data.risk.distribution} height={210} />
          </div>
          <Link href="/admin/policies" className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[11px] text-slate-400 transition hover:bg-white/[0.04]">
            <span>Active policy v{data.policy.version ?? "—"}</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <BrainCircuit className="h-4 w-4 text-violet-300" /> Model
            </div>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2 py-0.5 text-[9px] uppercase tracking-wider text-emerald-300">
              {data.model.version ?? "untrained"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Trained {relative(data.model.trained_at)} · Isolation Forest, supporting signal only
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {[
              ["Precision", metrics?.precision],
              ["Recall", metrics?.recall],
              ["F1", metrics?.f1],
              ["FPR", metrics?.false_positive_rate],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <div className="text-[10px] text-slate-500">{label as string}</div>
                <div className="mt-0.5 font-mono text-sm text-slate-200">{percent(value as number, 1)}</div>
              </div>
            ))}
          </div>
          {metrics?.confusion_matrix ? (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2 font-mono text-[10px] text-slate-500">
              <span>TP {metrics.confusion_matrix.tp}</span>
              <span>FP {metrics.confusion_matrix.fp}</span>
              <span>FN {metrics.confusion_matrix.fn}</span>
              <span>TN {metrics.confusion_matrix.tn}</span>
            </div>
          ) : null}
          <p className="mt-3 text-[10px] leading-relaxed text-slate-600">
            Illustrative metrics on synthetic labelled scenarios. ML boosts never override verified evidence.
          </p>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Agent mesh</h3>
            <Link href="/admin/system" className="text-[11px] text-violet-300 hover:text-violet-200">Inspect</Link>
          </div>
          <div className="mt-3 space-y-2">
            {agentHealth.length ? (
              agentHealth.map((agent) => (
                <div key={agent.name} className="flex items-center justify-between rounded-xl border border-white/[0.05] px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${agent.failures_24h ? "bg-amber-400" : "bg-emerald-400"}`} />
                    <span className="text-[11px] capitalize text-slate-300">{agent.name.replace(/_/g, " ")}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{agent.executions_24h} runs</span>
                </div>
              ))
            ) : (
              <Skeleton className="h-40" />
            )}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10px] text-slate-500">
            <span>Orchestrator</span>
            <span className="font-mono">{agents.data?.orchestrator.max_retries ?? 1} retries · {agents.data?.orchestrator.timeout_seconds ?? 8}s timeout</span>
          </div>
        </div>

        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ScrollText className="h-4 w-4 text-slate-400" /> Recent audit
            </div>
            <Link href="/admin/audit" className="text-[11px] text-slate-400 hover:text-slate-200">All events</Link>
          </div>
          <div className="mt-3 space-y-1.5">
            {data.recent_audit.length ? (
              data.recent_audit.slice(0, 6).map((entry) => (
                <div key={entry.id} className="rounded-lg px-2.5 py-2 transition hover:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate font-mono text-[10px] text-slate-400">{entry.action}</span>
                    <span className="shrink-0 text-[9px] text-slate-600">{relative(entry.created_at)}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-600">{entry.actor} · {entry.entity_type}</div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-slate-600">No audit events yet.</p>
            )}
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-300" />
            <h3 className="text-sm font-semibold text-slate-100">Latest agent run</h3>
          </div>
          {agents.data?.recent_runs?.[0] ? (
            <span className="font-mono text-[10px] text-slate-500">{agents.data.recent_runs[0].run_id}</span>
          ) : null}
        </div>
        <div className="mt-4">
          <AgentPipeline
            executions={
              agents.data?.agents
                ?.filter((agent) => agent.last_run)
                .map((agent, index) => ({
                  id: agent.last_run!.id,
                  run_id: "latest",
                  agent_name: agent.name,
                  sequence: index + 1,
                  status: agent.last_run!.status,
                  attempt: 1,
                  started_at: agent.last_run!.at,
                  finished_at: agent.last_run!.at,
                  duration_ms: agent.avg_duration_ms,
                  summary: agent.last_run!.summary || agent.description,
                  output: {},
                })) ?? []
            }
            compact
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { href: "/admin/users", icon: ShieldCheck, label: "People & roles", desc: "Provision accounts and least-privilege access." },
          { href: "/admin/policies", icon: Gauge, label: "Risk policy", desc: "Version weights, thresholds and escalation floors." },
          { href: "/admin/audit", icon: ScrollText, label: "Audit trail", desc: "Trace every sensitive action and decision." },
        ].map((item) => (
          <Link key={item.href} href={item.href} className="panel panel-hover group flex items-center gap-4 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]">
              <item.icon className="h-4 w-4 text-slate-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium text-slate-200">{item.label}</div>
              <div className="truncate text-[11px] text-slate-500">{item.desc}</div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
          </Link>
        ))}
      </div>
      <p className="text-right text-[10px] text-slate-600">Last updated {dateTime(new Date().toISOString())} · synthetic environment</p>
    </div>
  );
}
