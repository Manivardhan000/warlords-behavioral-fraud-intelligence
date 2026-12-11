"use client";

import { History, Loader2, RotateCcw, Save, ShieldAlert, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { Policy } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, dateTime } from "@/lib/utils";

const WEIGHT_META: Array<{ key: string; label: string; hint: string; tone: string }> = [
  { key: "frequency", label: "Frequency", hint: "Velocity vs busy-hour baseline", tone: "bg-sky-400" },
  { key: "amount", label: "Amount", hint: "Robust deviation from personal median", tone: "bg-cyan-400" },
  { key: "count", label: "Count", hint: "Transactions in the rolling window", tone: "bg-indigo-400" },
  { key: "cumulative", label: "Cumulative", hint: "Hourly / daily spend envelope", tone: "bg-violet-400" },
  { key: "beneficiary", label: "Beneficiary", hint: "Novel recipient or device", tone: "bg-amber-400" },
  { key: "time", label: "Time", hint: "Distance from typical active hours", tone: "bg-emerald-400" },
];

const RULE_META: Array<{ key: string; label: string; hint: string }> = [
  { key: "large_amount_floor", label: "Large amount floor", hint: "Single transfer ≥3× p95" },
  { key: "burst_floor", label: "Burst floor", hint: "≥12 transfers / 30 min" },
  { key: "cumulative_floor", label: "Cumulative floor", hint: "Cumulative spending spike" },
  { key: "new_beneficiary_floor", label: "New beneficiary floor", hint: "New payee + amount + timing" },
  { key: "ato_floor", label: "Account takeover floor", hint: "New device + payee + hour" },
  { key: "velocity_floor", label: "Velocity floor", hint: "Frequency + count + cumulative" },
  { key: "auto_case_threshold", label: "Auto case threshold", hint: "Create a case at or above" },
  { key: "auto_hold_threshold", label: "Auto hold threshold", hint: "Hold transfer at or above" },
];

interface PolicyResponse {
  active: Policy | null;
  history: Policy[];
}

export default function PolicyPage() {
  const { data, loading, error, refresh } = useApi<PolicyResponse>("/api/admin/risk-policies");
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [thresholds, setThresholds] = useState<Record<string, number>>({ low: 35, medium: 70, high: 90 });
  const [rules, setRules] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data?.active) return;
    setWeights(Object.fromEntries(Object.entries(data.active.weights).map(([key, value]) => [key, Math.round(value * 1000) / 10])));
    setThresholds(data.active.thresholds);
    setRules(data.active.rules);
  }, [data]);

  if (loading) return <PageSkeleton />;
  if (error || !data?.active) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-300">{error || "No active risk policy."}</p>
        <Button variant="outline" className="mt-3" onClick={refresh}>Retry</Button>
      </div>
    );
  }

  const active = data.active;
  const total = Object.values(weights).reduce((sum, value) => sum + Number(value || 0), 0);
  const validTotal = Math.abs(total - 100) < 0.11;
  const ordered = thresholds.low < thresholds.medium && thresholds.medium < thresholds.high;

  const save = async () => {
    if (!validTotal) {
      toast.error("Weights must sum to 100%");
      return;
    }
    if (!ordered) {
      toast.error("Thresholds must increase: low < medium < high");
      return;
    }
    if (reason.trim().length < 5) {
      toast.error("Add a short reason (at least 5 characters)");
      return;
    }
    setSaving(true);
    try {
      const response = await api.put<{ version: number }>("/api/admin/risk-policies", {
        weights: Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, Number(value) / 100])),
        thresholds,
        rules,
        reason: reason.trim(),
      });
      toast.success(`Policy v${response.version} is now active`);
      setReason("");
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Policy update failed");
    } finally {
      setSaving(false);
    }
  };

  const resetDefaults = () => {
    setWeights({ frequency: 25, amount: 20, count: 20, cumulative: 15, beneficiary: 10, time: 10 });
    setThresholds({ low: 35, medium: 70, high: 90 });
    setRules(active.rules);
    toast.info("Form reset to the current active baseline");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Explainable scoring"
        title="Risk policy"
        description="Version the six-signal composite score, band boundaries and deterministic escalation floors. Existing assessments retain the evidence they were decided on."
        actions={
          <>
            <Button variant="outline" onClick={resetDefaults}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button>
            <Button variant="violet" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Publish v{active.version + 1}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="border-violet-400/25 bg-violet-400/10 text-violet-200">Active v{active.version}</Badge>
        <Badge>Created {dateTime(active.created_at)}</Badge>
        <Badge tone={validTotal ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : "border-rose-400/25 bg-rose-400/10 text-rose-300"}>
          Weights {total.toFixed(1)}%
        </Badge>
        <Badge tone={ordered ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : "border-rose-400/25 bg-rose-400/10 text-rose-300"}>
          Bands {thresholds.low} / {thresholds.medium} / {thresholds.high}
        </Badge>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel p-5 xl:col-span-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-violet-300" />
            <h3 className="text-sm font-semibold text-slate-100">Composite weights</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">Each signal is normalised 0–1, multiplied by its weight and summed to 0–100.</p>
          <div className="mt-5 space-y-4">
            {WEIGHT_META.map((meta) => (
              <div key={meta.key} className="grid items-center gap-2 sm:grid-cols-[170px_1fr_90px]">
                <div>
                  <div className="text-xs font-medium text-slate-300">{meta.label}</div>
                  <div className="text-[10px] text-slate-600">{meta.hint}</div>
                </div>
                <div className="hidden h-1.5 overflow-hidden rounded-full bg-white/[0.05] sm:block">
                  <div className={cn("h-full rounded-full transition-all", meta.tone)} style={{ width: `${Math.min(100, Number(weights[meta.key] || 0) * 4)}%` }} />
                </div>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={weights[meta.key] ?? 0}
                    onChange={(event) => setWeights({ ...weights, [meta.key]: Number(event.target.value) })}
                    className="h-9 pr-7 text-right font-mono text-xs"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">%</span>
                </div>
              </div>
            ))}
          </div>
          {!validTotal ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200">
              <ShieldAlert className="h-3.5 w-3.5" />
              Weights must total 100% before publishing (currently {total.toFixed(1)}%).
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-100">Band boundaries</h3>
            <p className="mt-1 text-xs text-slate-500">Low 0–{thresholds.low - 1} · Medium {thresholds.low}–{thresholds.medium - 1} · High {thresholds.medium}–{thresholds.high - 1} · Critical {thresholds.high}–100.</p>
            <div className="mt-4 space-y-3">
              {[
                { key: "low", label: "Medium starts at", tone: "text-amber-300" },
                { key: "medium", label: "High starts at", tone: "text-orange-300" },
                { key: "high", label: "Critical starts at", tone: "text-rose-300" },
              ].map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3">
                  <span className={cn("text-[11px]", row.tone)}>{row.label}</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={thresholds[row.key] ?? 0}
                    onChange={(event) => setThresholds({ ...thresholds, [row.key]: Number(event.target.value) })}
                    className="h-8 w-20 text-right font-mono text-xs"
                  />
                </div>
              ))}
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/[0.05]">
              <div className="flex h-full">
                <div className="bg-emerald-400/80" style={{ width: `${thresholds.low}%` }} />
                <div className="bg-amber-400/80" style={{ width: `${Math.max(0, thresholds.medium - thresholds.low)}%` }} />
                <div className="bg-orange-400/80" style={{ width: `${Math.max(0, thresholds.high - thresholds.medium)}%` }} />
                <div className="bg-rose-400/80" style={{ width: `${Math.max(0, 100 - thresholds.high)}%` }} />
              </div>
            </div>
          </div>

          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-100">Version history</h3>
            </div>
            <div className="mt-3 space-y-2">
              {data.history.map((policy) => (
                <div key={policy.id} className="flex items-center justify-between rounded-xl border border-white/[0.05] px-3 py-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-300">v{policy.version} {policy.is_active ? <span className="text-emerald-400">· active</span> : ""}</div>
                    <div className="max-w-[180px] truncate text-[10px] text-slate-600">{policy.reason}</div>
                  </div>
                  <span className="text-[9px] text-slate-600">{dateTime(policy.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <h3 className="text-sm font-semibold text-slate-100">Escalation floors and actions</h3>
        <p className="mt-1 text-xs text-slate-500">
          Floors lift the composite score when a deterministic pattern is present. They never lower a score.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {RULE_META.map((rule) => (
            <div key={rule.key}>
              <Label htmlFor={rule.key}>{rule.label}</Label>
              <Input
                id={rule.key}
                type="number"
                min={0}
                max={100}
                value={rules[rule.key] ?? 0}
                onChange={(event) => setRules({ ...rules, [rule.key]: Number(event.target.value) })}
                className="h-9 font-mono text-xs"
              />
              <p className="mt-1 text-[10px] text-slate-600">{rule.hint}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 max-w-xl">
          <Label htmlFor="reason">Change reason</Label>
          <Textarea
            id="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this policy version is being published — stored in the audit trail."
            className="min-h-[76px] text-xs"
          />
        </div>
      </div>
    </div>
  );
}
