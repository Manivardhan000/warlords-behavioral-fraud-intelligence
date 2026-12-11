"use client";

import { ArrowUpRight, Clock3, Download, FileSpreadsheet, FolderCheck, Gauge, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { RiskDonut } from "@/components/charts/risk-donut";
import { RiskBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { downloadCsv } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { ReportsSummary } from "@/lib/types";
import { cn, dateTime, money, percent } from "@/lib/utils";

const RANGES = [7, 14, 30, 90];

export default function ReportsPage() {
  const [days, setDays] = useState(14);
  const [exporting, setExporting] = useState(false);
  const { data, loading, error, refresh } = useApi<ReportsSummary>(`/api/employee/reports/summary?days=${days}`, [days]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadCsv(`/api/employee/reports/export?days=${days}`, `warlords-fraud-report-${days}d.csv`);
      toast.success("CSV export downloaded", { description: "Includes every transaction in the selected window with risk fields." });
    } catch {
      toast.error("Export failed", { description: "Please retry in a moment." });
    } finally {
      setExporting(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div className="panel p-10 text-center">
        <p className="text-sm text-rose-300">{error || "Report unavailable."}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Retry</Button>
      </div>
    );
  }

  const highPlus = data.classification.high + data.classification.critical;
  const resolutionRate = data.cases.total ? data.cases.resolved / data.cases.total : 0;
  const maxWorkload = Math.max(...data.workload.map((item) => item.open + item.resolved), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reporting"
        title="Fraud operations report"
        description="Aggregated model performance, case throughput and workload across the synthetic bank. Exports contain transaction-level risk fields only."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-white/10 p-0.5">
              {RANGES.map((range) => (
                <button
                  key={range}
                  onClick={() => setDays(range)}
                  className={cn("rounded-lg px-3 py-1.5 text-[11px] transition", days === range ? "bg-white/[0.08] text-slate-100" : "text-slate-500 hover:text-slate-300")}
                >
                  {range}d
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting}>
              <Download className={cn("h-3.5 w-3.5", exporting && "animate-bounce")} /> {exporting ? "Exporting…" : "Export CSV"}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assessments" value={data.assessed} hint={`Last ${data.period_days} days`} icon={Gauge} accent="sky" />
        <StatCard label="High & critical" value={highPlus} hint={`${data.classification.critical} critical`} icon={ShieldAlert} accent="rose" />
        <StatCard label="Cases resolved" value={`${data.cases.resolved}/${data.cases.total}`} hint={`${percent(resolutionRate)} resolution rate`} icon={FolderCheck} accent="emerald" />
        <StatCard label="Avg resolution" value={`${data.cases.avg_resolution_hours}h`} hint="Resolved cases only" icon={Clock3} accent="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="panel p-5">
          <h3 className="text-sm font-semibold text-slate-100">Risk distribution</h3>
          <p className="mt-0.5 text-xs text-slate-500">Assessments updated in the period</p>
          <div className="mt-3">
            <RiskDonut data={data.classification} height={210} />
          </div>
        </div>

        <div className="panel p-5">
          <h3 className="text-sm font-semibold text-slate-100">Case status</h3>
          <p className="mt-0.5 text-xs text-slate-500">Cases touched in the period</p>
          {Object.keys(data.cases.by_status).length ? (
            <div className="mt-4 space-y-3">
              {Object.entries(data.cases.by_status).map(([status, count]) => {
                const total = Math.max(1, data.cases.total);
                return (
                  <div key={status}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="capitalize text-slate-300">{status.replace(/_/g, " ")}</span>
                      <span className="font-mono text-slate-500">{count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className={cn("h-full rounded-full", status === "resolved" ? "bg-emerald-400/80" : status === "escalated" ? "bg-rose-400/80" : status === "awaiting_customer" ? "bg-amber-400/80" : "bg-sky-400/80")}
                        style={{ width: `${(count / total) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <p className="mt-4 text-[11px] text-slate-500">No cases in this period.</p>}
        </div>

        <div className="panel p-5">
          <h3 className="text-sm font-semibold text-slate-100">Analyst workload</h3>
          <p className="mt-0.5 text-xs text-slate-500">Open vs resolved assignments</p>
          <div className="mt-4 space-y-3">
            {data.workload.map((person) => (
              <div key={person.employee}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{person.employee}</span>
                  <span className="font-mono text-slate-500">{person.open} open · {person.resolved} resolved</span>
                </div>
                <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                  <div className="bg-sky-400/80" style={{ width: `${(person.open / maxWorkload) * 100}%` }} />
                  <div className="bg-emerald-400/70" style={{ width: `${(person.resolved / maxWorkload) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Highest-risk transactions</h3>
            <p className="mt-0.5 text-xs text-slate-500">Top 8 by score within the selected window.</p>
          </div>
          <FileSpreadsheet className="h-4 w-4 text-slate-500" />
        </div>
        {data.high_risk.length ? (
          <div className="overflow-x-auto">
            <table className="table-shell">
              <thead>
                <tr>
                  <th>Transaction</th>
                  <th>Customer</th>
                  <th className="text-right">Amount</th>
                  <th>Band</th>
                  <th className="text-right">Score</th>
                  <th>Occurred</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.high_risk.map((row) => (
                  <tr key={row.transaction_id} className="cursor-pointer">
                    <td className="font-mono text-[11px] text-sky-300">{row.reference}</td>
                    <td>
                      <div className="text-xs text-slate-200">{row.customer}</div>
                      <div className="font-mono text-[10px] text-slate-600">{row.customer_ref}</div>
                    </td>
                    <td className="text-right text-xs text-slate-200">{money(row.amount)}</td>
                    <td><RiskBadge band={row.classification} /></td>
                    <td className="text-right font-mono text-xs text-slate-200">{row.score.toFixed(1)}</td>
                    <td className="whitespace-nowrap text-[11px] text-slate-500">{dateTime(row.occurred_at)}</td>
                    <td className="text-right">
                      <Link href={`/employee/transactions/${row.transaction_id}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-sky-400/30 hover:text-sky-300" aria-label={`Open ${row.reference}`}>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={ShieldAlert} title="No high-risk transactions" description="No assessments in this window crossed the high threshold." />}
      </div>

      <p className="text-[10px] leading-relaxed text-slate-600">
        All figures are computed from synthetic seeded data. Exports include the scenario tag for demo traceability; CSV is available today, PDF reporting is documented as a known limitation.
      </p>
    </div>
  );
}
