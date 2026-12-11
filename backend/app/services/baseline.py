from __future__ import annotations

from datetime import datetime, timedelta, timezone
from statistics import median

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BankAccount, BehavioralProfile, Transaction

MIN_INSUFFICIENT = 8
MIN_LIMITED = 25
LOOKBACK_DAYS = 120


def _percentile(values: list[float], q: float, fallback: float = 0.0) -> float:
    if not values:
        return fallback
    return float(np.percentile(values, q))


def _hour(value: datetime) -> int:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.hour


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def get_customer_debits(
    db: Session,
    customer_profile_id: int,
    before: datetime | None = None,
    exclude_transaction_id: int | None = None,
) -> list[Transaction]:
    account_ids = db.scalars(
        select(BankAccount.id).where(BankAccount.customer_profile_id == customer_profile_id)
    ).all()
    if not account_ids:
        return []
    query = select(Transaction).where(
        Transaction.account_id.in_(account_ids),
        Transaction.direction == "debit",
        Transaction.status.in_(["completed", "held"]),
    )
    if before is not None:
        before = _aware(before)
        query = query.where(Transaction.occurred_at < before)
        query = query.where(Transaction.occurred_at >= before - timedelta(days=LOOKBACK_DAYS))
    if exclude_transaction_id is not None:
        query = query.where(Transaction.id != exclude_transaction_id)
    return list(db.scalars(query.order_by(Transaction.occurred_at.asc())))


def compute_baseline(
    db: Session,
    customer_profile_id: int,
    as_of: datetime | None = None,
    exclude_transaction_id: int | None = None,
    persist: bool = True,
    quarantine_minutes: int = 120,
) -> dict:
    """Robust customer-specific behavioural baseline built only from prior activity.

    Transactions inside the recent quarantine window are excluded so that an ongoing
    burst cannot inflate its own baseline.
    """
    as_of = _aware(as_of) if as_of else datetime.now(timezone.utc)
    txns = get_customer_debits(db, customer_profile_id, before=as_of, exclude_transaction_id=exclude_transaction_id)
    if quarantine_minutes:
        cutoff = as_of - timedelta(minutes=quarantine_minutes)
        txns = [t for t in txns if _aware(t.occurred_at) < cutoff]
    amounts = [float(t.amount) for t in txns]
    n = len(amounts)

    if n:
        med = float(median(amounts))
        mean = float(np.mean(amounts))
        p95 = _percentile(amounts, 95, med)
        mad = float(median([abs(a - med) for a in amounts]))
        robust_scale = max(1.4826 * mad, 0.10 * med, 1.0)
        first = _aware(txns[0].occurred_at)
        last = _aware(txns[-1].occurred_at)
        span_days = max((last - first).total_seconds() / 86400.0, 0.5)
    else:
        med = mean = p95 = 0.0
        robust_scale = 1.0
        span_days = 1.0

    # Intervals between consecutive debits
    intervals = []
    for prev, cur in zip(txns, txns[1:]):
        delta = (_aware(cur.occurred_at) - _aware(prev.occurred_at)).total_seconds() / 60.0
        if delta >= 0:
            intervals.append(delta)
    median_interval = float(median(intervals)) if intervals else 0.0

    # Daily activity
    day_counts: dict[str, int] = {}
    day_spend: dict[str, float] = {}
    hour_counts: dict[int, int] = {}
    hour_spend: dict[int, float] = {}
    hour_buckets: dict[str, int] = {}
    for t in txns:
        ts = _aware(t.occurred_at)
        day = ts.strftime("%Y-%m-%d")
        day_counts[day] = day_counts.get(day, 0) + 1
        day_spend[day] = day_spend.get(day, 0.0) + float(t.amount)
        hour = ts.hour
        hour_counts[hour] = hour_counts.get(hour, 0) + 1
        hour_spend[hour] = hour_spend.get(hour, 0.0) + float(t.amount)
        bucket = ts.strftime("%Y-%m-%dT%H")
        hour_buckets[bucket] = hour_buckets.get(bucket, 0) + 1

    active_days = len(day_counts)
    txn_per_day = (n / active_days) if active_days else 0.0
    per_hour_counts = list(hour_buckets.values())
    # P90 of active hours is a stable "busy hour" expectation floor.
    txn_per_hour = max(_percentile([float(c) for c in per_hour_counts], 90, 1.0), 1.0)

    daily_spends = [float(v) for v in day_spend.values()]
    hourly_spends = [float(v) for v in hour_spend.values()]
    daily_p95 = max(_percentile(daily_spends, 95, med * 2), med)
    hourly_p95 = max(_percentile(hourly_spends, 95, med), med)

    hist = {str(h): c for h, c in sorted(hour_counts.items())}
    typical_hours = [
        h for h, c in hour_counts.items() if n and c / n >= 0.02
    ]
    if not typical_hours and hour_counts:
        typical_hours = [max(hour_counts, key=hour_counts.get)]

    known_beneficiaries = sorted(
        {t.counterparty_account for t in txns if t.counterparty_account}
    )
    known_devices = sorted({t.device_id for t in txns if t.device_id})

    if n < MIN_INSUFFICIENT:
        quality = "insufficient"
        confidence = 0.35
    elif n < MIN_LIMITED:
        quality = "limited"
        confidence = 0.65
    else:
        quality = "strong"
        confidence = 0.90

    # Prior fraud signal: resolved cases with adverse outcome on this customer's transactions
    from sqlalchemy import func

    from app.models import FraudCase  # local import avoids cyclic dependency

    prior_signal_count = int(
        db.scalar(
            select(func.count())
            .select_from(FraudCase)
            .where(
                FraudCase.customer_profile_id == customer_profile_id,
                FraudCase.resolution.in_(["rejected", "escalated"]),
            )
        )
        or 0
    )

    baseline = {
        "customer_profile_id": customer_profile_id,
        "sample_size": n,
        "median_amount": round(med, 2),
        "mean_amount": round(mean, 2),
        "p95_amount": round(p95, 2),
        "robust_scale": round(robust_scale, 2),
        "txn_per_hour": round(txn_per_hour, 3),
        "txn_per_day": round(txn_per_day, 3),
        "median_interval_minutes": round(median_interval, 1),
        "hourly_spending_p95": round(hourly_p95, 2),
        "daily_spending_p95": round(daily_p95, 2),
        "typical_hours": sorted(typical_hours),
        "hourly_histogram": hist,
        "known_beneficiaries": known_beneficiaries,
        "known_devices": known_devices,
        "active_days": active_days,
        "period_days": round(span_days, 1),
        "data_quality": quality,
        "confidence": confidence,
        "prior_fraud_signals": prior_signal_count,
        "as_of": as_of.isoformat(),
    }

    if persist:
        profile = db.scalar(
            select(BehavioralProfile).where(
                BehavioralProfile.customer_profile_id == customer_profile_id
            )
        )
        if profile is None:
            profile = BehavioralProfile(customer_profile_id=customer_profile_id)
            db.add(profile)
        profile.median_amount = med
        profile.mean_amount = mean
        profile.p95_amount = p95
        profile.robust_scale = robust_scale
        profile.txn_per_hour = txn_per_hour
        profile.txn_per_day = txn_per_day
        profile.median_interval_minutes = median_interval
        profile.hourly_spending_p95 = hourly_p95
        profile.daily_spending_p95 = daily_p95
        profile.typical_hours = sorted(typical_hours)
        profile.hourly_histogram = hist
        profile.known_beneficiaries = known_beneficiaries
        profile.known_devices = known_devices
        profile.sample_size = n
        profile.data_quality = quality
        profile.updated_at = datetime.now(timezone.utc)
        db.flush()

    return baseline
