from __future__ import annotations

import math

from app.agents.base import AgentContext, AgentResult, BaseAgent, evidence
from app.services.baseline import compute_baseline
from app.services.activity import activity_snapshot


def _logistic(x: float, center: float, slope: float) -> float:
    try:
        return 1.0 / (1.0 + math.exp(-slope * (x - center)))
    except OverflowError:
        return 0.0 if x < center else 1.0


class BehavioralAnalysisAgent(BaseAgent):
    name = "behavioral_analysis"
    title = "Behavioural Analysis Agent"
    description = "Builds and compares the customer's historical behavioural profile."

    def run(self, ctx: AgentContext) -> AgentResult:
        baseline = ctx.baseline or compute_baseline(ctx.db, ctx.customer_id, as_of=ctx.txn.occurred_at)
        snap = ctx.snapshot or activity_snapshot(ctx.db, ctx.txn, ctx.customer_id)
        quality = baseline.get("data_quality", "insufficient")
        median = float(baseline.get("median_amount") or 0)
        scale = float(baseline.get("robust_scale") or 1)
        amount = float(ctx.txn.amount)

        amount_z = (amount - median) / max(scale, 1.0)
        amount_score = _logistic(amount_z, center=2.2, slope=0.8)
        expected_hour = max(float(baseline.get("txn_per_hour") or 1), 1.0)
        freq_ratio = snap["count_1h"] / expected_hour
        freq_score = _logistic(freq_ratio, center=2.5, slope=1.0)
        expected_day = max(float(baseline.get("txn_per_day") or 1), 1.0)
        day_ratio = snap["count_24h"] / expected_day
        day_score = _logistic(day_ratio, center=2.2, slope=0.9)

        typical_hours = baseline.get("typical_hours") or []
        hour = snap["hour"]
        if quality == "insufficient":
            time_score = 0.2
        elif typical_hours and hour in typical_hours:
            time_score = 0.0
        else:
            distance = (
                min(min(abs(hour - h), 24 - abs(hour - h)) for h in typical_hours)
                if typical_hours
                else 6
            )
            time_score = 0.35 + min(distance / 8.0, 0.65)

        if quality == "insufficient":
            amount_score = min(amount_score, 0.5)
            freq_score = min(freq_score, 0.5)
            day_score = min(day_score, 0.5)

        score = (
            amount_score * 0.45 + freq_score * 0.35 + max(day_score, time_score) * 0.20
        ) * 100
        confidence = float(baseline.get("confidence") or 0.5)

        ev = [
            evidence(
                "behavioral.baseline",
                "Historical baseline established",
                f"{baseline.get('sample_size', 0)} prior debits analysed over "
                f"{baseline.get('period_days', 0)} days; median {median:,.2f}, "
                f"p95 {float(baseline.get('p95_amount') or 0):,.2f}.",
                "info",
                baseline.get("sample_size", 0),
            )
        ]
        if amount_z >= 2:
            ev.append(
                evidence(
                    "behavioral.amount_deviation",
                    "Amount deviates from the customer's norm",
                    f"Current amount {amount:,.2f} is {amount_z:.1f} robust standard deviations above "
                    f"the customer's median of {median:,.2f}.",
                    "high" if amount_z >= 4 else "medium",
                    round(amount_z, 2),
                )
            )
        if freq_ratio >= 2:
            ev.append(
                evidence(
                    "behavioral.frequency_deviation",
                    "Transaction frequency deviates from the norm",
                    f"{snap['count_1h']} transfers in the last hour vs a typical busy-hour rate of "
                    f"{expected_hour:.1f} ({freq_ratio:.1f}×).",
                    "critical" if freq_ratio >= 6 else "high",
                    round(freq_ratio, 2),
                )
            )
        if time_score >= 0.5:
            ev.append(
                evidence(
                    "behavioral.time_deviation",
                    "Atypical transaction timing",
                    f"Transaction at {hour:02d}:00 is outside the customer's usual activity window.",
                    "medium",
                    hour,
                )
            )
        if quality != "strong":
            ev.append(
                evidence(
                    "behavioral.data_quality",
                    "Limited behavioural history",
                    f"Baseline quality is '{quality}' ({baseline.get('sample_size', 0)} samples). "
                    "Missing history is not treated as evidence of fraud.",
                    "low",
                    baseline.get("sample_size", 0),
                )
            )

        normal_bits = (
            f"Typically transfers about {median:,.0f} per debit, roughly "
            f"{float(baseline.get('txn_per_day') or 0):.1f} debits per active day, "
            f"with activity around {self._hours_text(typical_hours)}."
        )
        if score >= 55:
            abnormal = (
                f"Current activity is materially different: {snap['count_1h']} transfers in the last hour "
                f"totalling {snap['sum_1h']:,.0f}, current transfer {amount:,.0f}."
            )
        elif score >= 25:
            abnormal = "Current activity shows a moderate deviation from the historical profile."
        else:
            abnormal = "Current activity is broadly consistent with the customer's historical behaviour."

        return AgentResult(
            agent=self.name,
            status="completed",
            score=score,
            confidence=confidence,
            summary=f"{normal_bits} {abnormal}",
            evidence=ev,
            data_quality=quality,
            details={
                "amount_z": round(amount_z, 2),
                "amount_score": round(amount_score, 3),
                "frequency_ratio": round(freq_ratio, 2),
                "frequency_score": round(freq_score, 3),
                "daily_count_ratio": round(day_ratio, 2),
                "time_score": round(time_score, 3),
                "normal_behaviour": normal_bits,
                "abnormal_behaviour": abnormal,
                "baseline": {
                    "median_amount": median,
                    "p95_amount": baseline.get("p95_amount"),
                    "txn_per_hour": baseline.get("txn_per_hour"),
                    "txn_per_day": baseline.get("txn_per_day"),
                    "typical_hours": typical_hours,
                    "sample_size": baseline.get("sample_size"),
                },
            },
        )

    @staticmethod
    def _hours_text(hours: list[int]) -> str:
        if not hours:
            return "unknown hours"
        return f"{min(hours):02d}:00–{max(hours):02d}:59"
