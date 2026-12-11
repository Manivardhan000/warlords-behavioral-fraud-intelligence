"use client";

import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Database,
  Network,
  RefreshCw,
  Scale,
  SearchCheck,
  Sparkles,
  Timer,
  Wifi,
} from "lucide-react";
import { useState } from "react";
import { AgentPipeline } from "@/components/ai/agent-pipeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useApi } from "@/lib/use-api";
import type { AdminOverview, AgentExecution, AgentStatus, AgentsOverview } from "@/lib/types";
import { labelize, percent, relative } from "@/lib/utils";

const agentIcons: Record<string, typeof Activity> = {
  transaction_monitoring: Activity,
  behavioral_analysis: Sparkles,
  network_intelligence: Network,
  fraud_investigation: SearchCheck,
  decision_support: Scale,
};

export default function SystemPage() {
  const agents = useApi<AgentsOverview>("/api/ai/agents/status");
  const overview = useApi<AdminOverview>("/api/admin/overview");
  const [runId, setRunId] = useState<string | null>(null);
  const run = useApi<{ run_id: string; agents: AgentExecution[]; assessment: { risk_score: number; classification: string; evidence: unknown[] } | null }>(
    runId ? `/api/ai/investigations/${runId}` : null,
  );

  if (agents.loading) return <PageSkeleton />;
  if (agents.error || !agents.data) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{agents.error || "Agent telemetry unavailable."}</p>
        <Button variant="outline" className="mt-3" onClick={agents.refresh}>Retry</Button>
      </div>
    );
  }

  const data = agents.data;
  const metrics = (overview.data?.model.metrics ?? {}) as Record<string, any>;
  const healthy = data.agents.every((agent) => agent.status === "healthy");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="AI operations"
        title="Agent mesh & model"
        description="Live execution telemetry for the five-agent orchestrator, deterministic fallbacks and the Isolation Forest support model."
        actions={
          <Button variant="outline" onClick={() => { agents.refresh(); overview.refresh(); }}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh telemetry
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <span className="label">Mesh status</span>
            <Badge tone={healthy ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : "border-amber-400/25 bg-amber-400/10 text-amber-300"}>
              {healthy ? "Healthy" : "Degraded"}
            </Badge>
          </div>
          <div className="mt-3 font-display text-2xl font-semibold text-white">{data.agents.length} agents</div>
          <p className="mt-1 text-[11px] text-slate-500">Data source: {data.data_source}</p>
        </div>
        <div className="panel p-5">
          <span className="label">Executions · 24h</span>
          <div className="mt-3 font-display text-2xl font-semibold text-white">{data.agents.reduce((sum, agent) => sum + agent.executions_24h, 0)}</div>
          <p className="mt-1 text-[11px] text-slate-500">{data.agents.reduce((sum, agent) => sum + agent.failures_24h, 0)} failures recorded</p>
        </div>
        <div className="panel p-5">
          <span className="label">Orchestrator</span>
          <div className="mt-3 font-display text-2xl font-semibold text-white">{data.orchestrator.timeout_seconds}s</div>
          <p className="mt-1 text-[11px] text-slate-500">Timeout · {data.orchestrator.max_retries} retries · dedupe {data.orchestrator.duplicate_guard_minutes}m</p>
        </div>
        <div className="panel p-5">
          <span className="label">Narrative LLM</span>
          <div className="mt-3 flex items-center gap-2 font-display text-2xl font-semibold text-white">
            <Wifi className={`h-5 w-5 ${data.llm.configured ? "text-emerald-400" : "text-slate-600"}`} />
            {data.llm.configured ? "Configured" : "Optional"}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.llm.configured ? `Provider: ${data.llm.provider}` : "Evidence-only fallback active; detection unaffected"}
          </p>
        </div>
      </div>

      <div className="panel p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Sequential pipeline</h3>
            <p className="mt-0.5 text-xs text-slate-500">Monitoring → Behavioural → Network → Investigation → Decision</p>
          </div>
          <Badge>Tracks every attempt</Badge>
        </div>
        <div className="mt-5 flex flex-wrap items-stretch gap-2">
          {data.pipeline.map((name, index) => {
            const agent = data.agents.find((item) => item.name === name);
            const Icon = agentIcons[name] ?? Activity;
            return (
              <div key={name} className="flex flex-1 items-center gap-2">
                <div className="min-w-[150px] flex-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]">
                      <Icon className="h-3.5 w-3.5 text-sky-300" />
                    </span>
                    <span className={`h-1.5 w-1.5 rounded-full ${agent?.failures_24h ? "bg-amber-400" : "bg-emerald-400"}`} />
                  </div>
                  <div className="mt-2.5 text-[11px] font-semibold text-slate-200">{labelize(name)}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">{agent?.executions_24h ?? 0} runs · {Math.round(agent?.avg_duration_ms ?? 0)}ms</div>
                </div>
                {index < data.pipeline.length - 1 ? <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-slate-700 sm:block" /> : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <h3 className="text-sm font-semibold text-slate-100">Agent telemetry</h3>
          {data.agents.map((agent: AgentStatus) => {
            const Icon = agentIcons[agent.name] ?? Activity;
            return (
              <div key={agent.name} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]">
                    <Icon className="h-4 w-4 text-sky-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-slate-200">{agent.title}</span>
                      <Badge tone={agent.failures_24h ? "border-amber-400/25 bg-amber-400/10 text-amber-300" : "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"}>
                        {agent.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{agent.description}</p>
                    <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[10px] text-slate-600">
                      <span>{agent.executions_24h} runs</span>
                      <span>{agent.failures_24h} failed</span>
                      <span>{Math.round(agent.avg_duration_ms)}ms avg</span>
                      <span>{agent.last_run ? relative(agent.last_run.at) : "never"}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 sm:justify-end">
                  {agent.last_run && data.recent_runs.some((item) => item.transaction_id === agent.last_run!.transaction_id) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const match = data.recent_runs.find((item) => item.transaction_id === agent.last_run!.transaction_id);
                        if (match) setRunId(match.run_id);
                      }}
                    >
                      Last run
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-violet-300" />
              <h3 className="text-sm font-semibold text-slate-100">Isolation Forest</h3>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{overview.data?.model.version ?? "v1"} · trained {relative(overview.data?.model.trained_at)}</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[
                ["Precision", metrics.precision],
                ["Recall", metrics.recall],
                ["F1", metrics.f1],
                ["FPR", metrics.false_positive_rate],
              ].map(([label, value]) => (
                <div key={label as string} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                  <div className="text-[10px] text-slate-500">{label as string}</div>
                  <div className="mt-0.5 font-mono text-sm text-slate-200">{percent(value as number, 1)}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-600">Confusion matrix</div>
              <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10px] text-slate-500">
                <span>True positive {metrics.confusion_matrix?.tp ?? "—"}</span>
                <span>False positive {metrics.confusion_matrix?.fp ?? "—"}</span>
                <span>False negative {metrics.confusion_matrix?.fn ?? "—"}</span>
                <span>True negative {metrics.confusion_matrix?.tn ?? "—"}</span>
              </div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-slate-600">
              Evaluated on synthetic holdout + labelled scenarios. Supporting signal, capped at +8 points.
            </p>
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-300" />
              <h3 className="text-sm font-semibold text-slate-100">Fallback posture</h3>
            </div>
            <div className="mt-3 space-y-2.5 text-[11px] text-slate-500">
              {[
                [CheckCircle2, "Deterministic risk engine is always executed"],
                [Cpu, "ML artifact loaded per request with graceful absence"],
                [Timer, `${data.orchestrator.max_retries + 1} attempts per agent before fallback`],
                [CheckCircle2, "LLM never gates detection or case creation"],
              ].map(([Icon, text], index) => (
                <div key={index} className="flex items-start gap-2">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                  <span>{text as string}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <h3 className="text-sm font-semibold text-slate-100">Recent runs</h3>
        <p className="mt-0.5 text-xs text-slate-500">A run groups the five agent executions for one transaction.</p>
        <div className="mt-4 divide-y divide-white/[0.04]">
          {data.recent_runs.length ? (
            data.recent_runs.map((runItem) => (
              <button key={runItem.run_id} onClick={() => setRunId(runItem.run_id)} className="flex w-full items-center justify-between gap-3 px-1 py-3 text-left transition hover:bg-white/[0.02]">
                <div className="min-w-0">
                  <div className="truncate font-mono text-[11px] text-sky-300">{runItem.run_id}</div>
                  <div className="mt-0.5 text-[10px] text-slate-600">Txn #{runItem.transaction_id} · last agent {labelize(runItem.latest_agent)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge tone={runItem.status === "completed" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : "border-rose-400/25 bg-rose-400/10 text-rose-300"}>
                    {runItem.status}
                  </Badge>
                  <span className="text-[10px] text-slate-600">{relative(runItem.at)}</span>
                  <ArrowRight className="h-3 w-3 text-slate-600" />
                </div>
              </button>
            ))
          ) : (
            <p className="py-6 text-center text-xs text-slate-600">No recent runs.</p>
          )}
        </div>
      </div>

      <Dialog
        open={Boolean(runId)}
        onClose={() => setRunId(null)}
        title="Agent run inspector"
        description={runId || undefined}
        width="max-w-2xl"
      >
        {run.loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading execution trace…</p>
        ) : run.error ? (
          <p className="py-6 text-center text-xs text-rose-300">{run.error}</p>
        ) : run.data ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs">
              <span className="text-slate-400">Composite score</span>
              <span className="font-mono text-slate-200">
                {run.data.assessment ? `${run.data.assessment.risk_score.toFixed(1)} · ${run.data.assessment.classification}` : "—"}
              </span>
            </div>
            <AgentPipeline executions={run.data.agents} />
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
