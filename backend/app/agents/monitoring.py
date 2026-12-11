from __future__ import annotations

import math

from app.agents.base import AgentContext, AgentResult, BaseAgent, evidence
from app.services.activity import activity_snapshot


def _logistic(x: float, center: float, slope: float) -> float:
    try:
        return 1.0 / (1.0 + math.exp(-slope * (x - center)))
    except OverflowError:
        return 0.0 if x < center else 1.0


class TransactionMonitoringAgent(BaseAgent):
    name = "transaction_monitoring"
    title = "Transaction Monitoring Agent"
    description = "Detects velocity, burst, repetition and cumulative-spending patterns."

    def run(self, ctx: AgentContext) -> AgentResult:
        snap = ctx.snapshot or activity_snapshot(ctx.db, ctx.txn, ctx.customer_id)
        baseline = ctx.baseline
        ev: list[dict] = []

        hourly_p95 = max(float(baseline.get("hourly_spending_p95") or 0), 1.0)
        freq_score = _logistic(float(snap["count_1h"]), center=6.0, slope=0.30)
        burst_score = max(
            _logistic(float(snap["count_10m"]), center=5.0, slope=0.45),
            _logistic(float(snap["count_30m"]), center=7.0, slope=0.35),
        )
        cumulative_score = _logistic(snap["sum_1h"] / hourly_p95, center=1.6, slope=0.9)

        if snap["count_1h"] >= 4:
            ev.append(
                evidence(
                    "monitoring.frequency",
                    "Elevated transaction frequency",
                    f"{snap['count_1h']} debits within the last hour.",
                    "high" if snap["count_1h"] >= 10 else "medium",
                    snap["count_1h"],
                )
            )
        if snap["count_30m"] >= 8 or snap["count_10m"] >= 5:
            ev.append(
                evidence(
                    "monitoring.burst",
                    "Transaction burst detected",
                    f"{snap['count_30m']} transactions in 30 minutes; {snap['count_10m']} in the last 10 minutes.",
                    "critical",
                    snap["count_30m"],
                )
            )
        if snap["same_amount_1h"] >= 5:
            ev.append(
                evidence(
                    "monitoring.repeated_amount",
                    "Repeated same-amount transfers",
                    f"{snap['same_amount_1h']} transfers of exactly {float(ctx.txn.amount):,.2f} within one hour.",
                    "high" if snap["same_amount_1h"] >= 8 else "medium",
                    snap["same_amount_1h"],
                )
            )
        if snap["different_amount_burst"]:
            ev.append(
                evidence(
                    "monitoring.different_amounts",
                    "Burst with varying amounts",
                    f"{snap['count_1h']} transfers with {snap['distinct_amounts_1h']} distinct amounts in one hour "
                    "(not detected by same-amount matching alone).",
                    "high",
                    snap["distinct_amounts_1h"],
                )
            )
        if snap["increasing_trend"]:
            ev.append(
                evidence(
                    "monitoring.escalating_sequence",
                    "Steadily increasing transfer sequence",
                    "Amounts increase across consecutive transfers within the window.",
                    "medium",
                    None,
                )
            )
        if snap["sum_1h"] >= 1.5 * hourly_p95:
            ev.append(
                evidence(
                    "monitoring.cumulative",
                    "Unusual cumulative hourly spending",
                    f"Cumulative debits of {snap['sum_1h']:,.2f} in one hour vs baseline hourly p95 "
                    f"of {hourly_p95:,.2f}.",
                    "critical" if snap["sum_1h"] >= 3 * hourly_p95 else "high",
                    snap["sum_1h"],
                )
            )
        if snap["distinct_beneficiaries_24h"] >= 4:
            ev.append(
                evidence(
                    "monitoring.many_beneficiaries",
                    "Many distinct beneficiaries",
                    f"{snap['distinct_beneficiaries_24h']} distinct recipients in 24 hours.",
                    "medium",
                    snap["distinct_beneficiaries_24h"],
                )
            )

        score = max(freq_score, burst_score, cumulative_score)
        if snap["different_amount_burst"] or snap["same_amount_1h"] >= 5:
            score = max(score, 0.72)
        if snap["count_30m"] >= 12:
            score = max(score, 0.9)
        if not ev:
            score = min(score, 0.35)

        quality = baseline.get("data_quality", "limited")
        confidence = {"strong": 0.9, "limited": 0.65, "insufficient": 0.35}.get(quality, 0.5)
        summary = (
            f"Observed {snap['count_1h']} debit(s) in one hour, {snap['sum_1h']:,.0f} cumulative, "
            f"{snap['same_amount_1h']} same-amount and {snap['distinct_amounts_1h']} distinct amounts. "
            + (
                "Pattern is consistent with a transaction burst."
                if score >= 0.6
                else "No strong velocity or burst pattern detected."
            )
        )

        return AgentResult(
            agent=self.name,
            status="completed",
            score=score * 100,
            confidence=confidence,
            summary=summary,
            evidence=ev,
            data_quality=quality,
            details={
                "count_10m": snap["count_10m"],
                "count_30m": snap["count_30m"],
                "count_1h": snap["count_1h"],
                "count_24h": snap["count_24h"],
                "sum_1h": snap["sum_1h"],
                "sum_24h": snap["sum_24h"],
                "same_amount_1h": snap["same_amount_1h"],
                "distinct_amounts_1h": snap["distinct_amounts_1h"],
                "different_amount_burst": snap["different_amount_burst"],
                "increasing_trend": snap["increasing_trend"],
                "hourly_spending_p95": hourly_p95,
                "components": {
                    "frequency": round(freq_score, 3),
                    "burst": round(burst_score, 3),
                    "cumulative": round(cumulative_score, 3),
                },
            },
        )
