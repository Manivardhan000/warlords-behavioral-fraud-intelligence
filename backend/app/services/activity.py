from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BankAccount, Transaction


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def customer_account_ids(db: Session, customer_id: int) -> list[int]:
    return list(
        db.scalars(select(BankAccount.id).where(BankAccount.customer_profile_id == customer_id))
    )


def activity_snapshot(db: Session, txn: Transaction, customer_id: int) -> dict:
    account_ids = customer_account_ids(db, customer_id)
    at = aware(txn.occurred_at)
    window_start = at - timedelta(hours=24)
    txns = list(
        db.scalars(
            select(Transaction)
            .where(
                Transaction.account_id.in_(account_ids),
                Transaction.direction == "debit",
                Transaction.status != "rejected",
                Transaction.occurred_at >= window_start,
                Transaction.occurred_at <= at,
            )
            .order_by(Transaction.occurred_at.asc())
        )
    )
    if txn.id and all(t.id != txn.id for t in txns):
        txns.append(txn)

    t1h = at - timedelta(hours=1)
    t10m = at - timedelta(minutes=10)
    t30m = at - timedelta(minutes=30)

    in_1h = [t for t in txns if aware(t.occurred_at) >= t1h]
    in_30m = [t for t in txns if aware(t.occurred_at) >= t30m]
    in_10m = [t for t in txns if aware(t.occurred_at) >= t10m]
    in_24h = txns

    prior = [t for t in txns if t.id != txn.id and aware(t.occurred_at) < at]
    previous = prior[-1] if prior else None
    interval_minutes = (
        (at - aware(previous.occurred_at)).total_seconds() / 60.0 if previous else None
    )

    def amounts(rows: list[Transaction]) -> list[float]:
        return [float(t.amount) for t in rows]

    same_amount_1h = 0
    if in_1h:
        rounded = [round(float(t.amount), 2) for t in in_1h]
        target = round(float(txn.amount), 2)
        same_amount_1h = sum(1 for a in rounded if a == target)

    distinct_amounts_1h = len({round(float(t.amount), 2) for t in in_1h})
    beneficiaries_24h = {t.counterparty_account for t in in_24h if t.counterparty_account}
    amounts_1h = amounts(in_1h)

    increasing_trend = False
    if len(in_1h) >= 3:
        ordered = sorted(in_1h, key=lambda t: aware(t.occurred_at))
        vals = [float(t.amount) for t in ordered]
        increasing = sum(1 for a, b in zip(vals, vals[1:]) if b > a)
        increasing_trend = increasing >= max(2, int(len(vals) * 0.75))

    return {
        "count_10m": len(in_10m),
        "count_30m": len(in_30m),
        "count_1h": len(in_1h),
        "count_24h": len(in_24h),
        "sum_1h": round(sum(amounts_1h), 2),
        "sum_24h": round(sum(amounts(in_24h)), 2),
        "avg_amount_1h": round(sum(amounts_1h) / len(amounts_1h), 2) if amounts_1h else 0,
        "distinct_amounts_1h": distinct_amounts_1h,
        "same_amount_1h": same_amount_1h,
        "different_amount_burst": len(in_1h) >= 5 and distinct_amounts_1h >= max(3, len(in_1h) // 2),
        "increasing_trend": increasing_trend,
        "distinct_beneficiaries_24h": len(beneficiaries_24h),
        "interval_minutes": round(interval_minutes, 1) if interval_minutes is not None else None,
        "previous_transaction_id": previous.id if previous else None,
        "hour": at.hour,
        "weekday": at.weekday(),
    }
