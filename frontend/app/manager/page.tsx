"use client";

import { ArrowUpRight, BellRing, CheckCircle2, Clock3, Gavel, RotateCw, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { StatusBadge } from "@/components/ui/badge";import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/skeleton";
import type { ManagerOverview } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { money, relative } from "@/lib/utils";

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  hint: string;
  icon: typeof BellRing;
  tone: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">{label}</div>
          <div className="mt-2 font-display text-2xl font-semibold tracking-tight text-white">{value}</div>
          <div className="mt-1 text-[11px] text-slate-500">{hint}</div>
        </div>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${tone}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </Card>
  );
}

export default function ManagerOverviewPage() {
  const { data, loading, error, refresh } = useApi<ManagerOverview>("/api/manager/overview");

  useEffect(() => {
    const id = setInterval(refresh, 30000);
    return () => clearInterval(id);
  }, [refresh]);

  if (loading && !data) return <PageSkeleton />;

  if (error && !data) {
    return (
      <div className="panel p-8 text-center">
        <p className="text-sm text-rose-200">{error}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={refresh}>
          Try again
        </Button>
      </div>
    );
  }

  const notifications = data?.notifications ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Escalation desk"
        title="Manager inbox"
        description="Analysts escalate transfers they are not certain about. Read why the transfer was flagged, then accept the concern, decline it or investigate yourself."
        actions={
          <Button variant="outline" size="sm" onClick={refresh}>
            <RotateCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting decision"
          value={data?.pending_escalations ?? "—"}
          hint="escalated by analysts"
          icon={BellRing}
          tone="border-amber-400/25 bg-amber-400/[0.08] text-amber-300"
        />
        <StatCard
          label="Under investigation"
          value={data?.investigating ?? "—"}
          hint={`${data?.my_investigations ?? 0} assigned to you`}
          icon={Gavel}
          tone="border-violet-400/25 bg-violet-400/[0.08] text-violet-300"
        />
        <StatCard
          label="Decided today"
          value={data?.decided_today ?? "—"}
          hint="escalations resolved"
          icon={CheckCircle2}
          tone="border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300"
        />
        <StatCard
          label="Funds on hold"
          value={money(data?.held_value)}
          hint="across all held transfers"
          icon={Wallet}
          tone="border-sky-400/25 bg-sky-400/[0.08] text-sky-300"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Escalations waiting for you"
            subtitle="Newest first · refreshes every 30 seconds"
            action={
              <Link href="/manager/escalations" className="text-[11px] font-medium text-amber-300 transition hover:text-amber-200">
                View all
              </Link>
            }
          />
          <CardBody className="p-3">
            {notifications.length === 0 ? (
              <EmptyState
                icon={BellRing}
                title="No escalations waiting"
                description="When an analyst escalates a case, it will appear here with the reason and a plain-language explanation."
              />
            ) : (
              <ul className="space-y-2">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/manager/escalations/${item.id}`}
                      className="group flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5 transition hover:border-amber-400/25 hover:bg-amber-400/[0.04] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">{item.case_ref}</span>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="mt-1.5 truncate text-sm font-medium text-slate-100">
                          {item.customer?.name ?? "Customer"} · {money(item.transaction?.amount)}
                        </div>
                        <div className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                          {item.escalation.reason ?? "No escalation reason recorded"}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-600">
                          <Clock3 className="h-3 w-3" />
                          {item.escalation.escalated_by ?? "Analyst"}
                          {item.escalation.escalated_at ? ` · ${relative(item.escalation.escalated_at)}` : ""}
                        </div>
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-300 transition group-hover:translate-x-0.5">
                        Review
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="How decisions work" subtitle="Every decision is recorded" />
          <CardBody className="space-y-3">
            {[
              {
                title: "Accept",
                text: "Uphold the analyst's concern: the held transfer is blocked and the money is returned to the customer's balance.",
                tone: "border-rose-400/20 bg-rose-400/[0.05] text-rose-200",
              },
              {
                title: "Decline",
                text: "Release the transfer: the payment completes and the case closes as allowed.",
                tone: "border-emerald-400/20 bg-emerald-400/[0.05] text-emerald-200",
              },
              {
                title: "Investigate",
                text: "Keep the funds on hold and take the case yourself so you can gather more evidence first.",
                tone: "border-violet-400/20 bg-violet-400/[0.05] text-violet-200",
              },
            ].map((option) => (
              <div key={option.title} className={`rounded-xl border px-3.5 py-3 ${option.tone}`}>
                <div className="text-xs font-semibold">{option.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{option.text}</p>
              </div>
            ))}
            <p className="text-[10px] leading-relaxed text-slate-600">
              Each decision writes a case note and an audit record with your reason.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
