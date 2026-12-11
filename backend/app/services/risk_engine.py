from __future__ import annotations

import math
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import RiskAssessment, RiskEvidence, Transaction
from app.services import ml as ml_service
from app.services.activity import activity_snapshot, aware
from app.services.baseline import compute_baseline
from app.services.network import analyze_transaction_network
from app.services.policy import classify, get_active_policy

ENGINE_VERSION = "4.0"

FEATURE_LABELS = {
    "frequency": "Transaction frequency deviation",
    "amount": "Historical amount deviation",
    "count": "Transaction count deviation",
    "cumulative": "Cumulative spending deviation",
    "beneficiary": "Beneficiary familiarity",
    "time": "Transaction time deviation",
}


def _logistic(x: float, center: float, slope: float) -> float:
    try:
        return 1.0 / (1.0 + math.exp(-slope * (x - center)))
    except OverflowError:
        return 0.0 if x < center else 1.0


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def _severity(score: float) -> str:
    if score >= 0.85:
        return "critical"
    if score >= 0.65:
        return "high"
    if score >= 0.4:
        return "medium"
    if score >= 0.15:
        return "low"
    return "info"


def _money(value: float) -> str:
    return f"₹{value:,.0f}"


def _hour_text(hours: list[int]) -> str:
    hours = sorted(hours)
    if not hours:
        return "unknown"
    ranges = []
    start = prev = hours[0]
    for h in hours[1:]:
        if h == prev + 1:
            prev = h
            continue
        ranges.append((start, prev))
        start = prev = h
    ranges.append((start, prev))
    return ", ".join(f"{a:02d}:00–{b:02d}:59" for a, b in ranges)


def _feature(
    key: str,
    raw: float,
    baseline_value: float,
    normalized: float,
    weight: float,
    evidence: str,
) -> dict:
    normalized = round(_clamp(normalized), 3)
    contribution = round(normalized * weight * 100, 1)
    return {
        "key": key,
        "label": FEATURE_LABELS[key],
        "raw": round(raw, 2),
        "baseline": round(baseline_value, 2),
        "normalized": normalized,
        "weight": round(weight, 3),
        "contribution": contribution,
        "evidence": evidence,
        "severity": _severity(normalized),
    }


def _compute_features(baseline: dict, snap: dict, txn: Transaction, weights: dict) -> dict:
    quality = baseline.get("data_quality", "insufficient")
    cold = quality == "insufficient"
    median = float(baseline.get("median_amount") or 0)
    scale = float(baseline.get("robust_scale") or 1)
    p95 = float(baseline.get("p95_amount") or median)
    amount = float(txn.amount)
    observed_1h = snap["count_1h"]
    expected_hour = max(float(baseline.get("txn_per_hour") or 1), 1.0)
    freq_ratio = observed_1h / expected_hour
    freq_ratio_score = _logistic(freq_ratio, center=2.5, slope=1.1)
    freq_abs_score = _logistic(float(observed_1h), center=8.0, slope=0.22)
    freq_score = max(freq_ratio_score, freq_abs_score * 0.85)

    z = (amount - median) / max(scale, 1.0)
    amount_score = _logistic(z, center=2.2, slope=0.85)
    if amount <= p95:
        amount_score = min(amount_score, 0.65)
    if cold:
        amount_score = min(amount_score, 0.55)

    observed_24h = snap["count_24h"]
    expected_day = max(float(baseline.get("txn_per_day") or 1), 1.0)
    count_ratio = observed_24h / expected_day
    count_ratio_score = _logistic(count_ratio, center=2.2, slope=0.9)
    count_abs_score = _logistic(float(observed_24h), center=12.0, slope=0.20)
    count_score = max(count_ratio_score, count_abs_score * 0.85)
    if cold:
        count_score = min(count_score, 0.55)

    hourly_p95 = max(float(baseline.get("hourly_spending_p95") or median), 1.0)
    daily_p95 = max(float(baseline.get("daily_spending_p95") or median), 1.0)
    hourly_ratio = snap["sum_1h"] / hourly_p95
    daily_ratio = snap["sum_24h"] / daily_p95
    cumulative_score = max(
        _logistic(hourly_ratio, center=1.6, slope=0.9),
        _logistic(daily_ratio, center=1.8, slope=0.8),
    )
    if cold:
        cumulative_score = min(cumulative_score, 0.55)

    known_beneficiaries = set(baseline.get("known_beneficiaries") or [])
    known_devices = set(baseline.get("known_devices") or [])
    new_beneficiary = bool(
        txn.counterparty_account and txn.counterparty_account not in known_beneficiaries
    )
    new_device = bool(txn.device_id and txn.device_id not in known_devices)
    if new_beneficiary and new_device:
        beneficiary_score = 1.0
    elif new_beneficiary:
        beneficiary_score = 0.78
    elif new_device:
        beneficiary_score = 0.5
    else:
        beneficiary_score = 0.0
    if cold:
        beneficiary_score = min(beneficiary_score, 0.5)

    typical_hours = baseline.get("typical_hours") or []
    hour = snap["hour"]
    histogram = baseline.get("hourly_histogram") or {}
    total = sum(int(v) for v in histogram.values()) or 1
    hour_share = int(histogram.get(str(hour), 0)) / total
    if cold:
        time_score = 0.25
    elif hour in typical_hours and hour_share >= 0.02:
        time_score = 0.0
    else:
        if typical_hours:
            distance = min(min(abs(hour - h), 24 - abs(hour - h)) for h in typical_hours)
        else:
            distance = 6
        time_score = 0.35 + min(distance / 8.0, 0.65)
        if hour_share >= 0.02:
            time_score *= 0.7

    features = {
        "frequency": _feature(
            "frequency",
            observed_1h,
            expected_hour,
            freq_score,
            weights["frequency"],
            f"{observed_1h} transfer(s) in the last hour vs a typical busy-hour rate of "
            f"{expected_hour:.1f} ({freq_ratio:.1f}×).",
        ),
        "amount": _feature(
            "amount",
            amount,
            median,
            amount_score,
            weights["amount"],
            f"Current transfer {_money(amount)} is at robust z-score {z:.1f} against the customer's "
            f"median {_money(median)} (95th percentile {_money(p95)})."
            + (" Baseline history is limited, so this signal is capped." if cold else ""),
        ),
        "count": _feature(
            "count",
            observed_24h,
            expected_day,
            count_score,
            weights["count"],
            f"{observed_24h} transaction(s) in 24 hours vs a typical {expected_day:.1f} per active day "
            f"({count_ratio:.1f}×)."
            + (" Baseline history is limited, so this signal is capped." if cold else ""),
        ),
        "cumulative": _feature(
            "cumulative",
            snap["sum_1h"],
            hourly_p95,
            cumulative_score,
            weights["cumulative"],
            f"{_money(snap['sum_1h'])} spent in the last hour vs hourly p95 {_money(hourly_p95)}; "
            f"{_money(snap['sum_24h'])} in 24h vs daily p95 {_money(daily_p95)}.",
        ),
        "beneficiary": _feature(
            "beneficiary",
            1 if new_beneficiary else 0,
            0,
            beneficiary_score,
            weights["beneficiary"],
            (
                f"Recipient {txn.counterparty_account or 'n/a'} has not appeared in this customer's history."
                if new_beneficiary
                else "Recipient is a previously used beneficiary."
            )
            + (f" Device {txn.device_id} is new for this customer." if new_device else "")
            + (" No reliable beneficiary history exists; signal capped." if cold else ""),
        ),
        "time": _feature(
            "time",
            hour,
            0,
            time_score,
            weights["time"],
            (
                f"Transaction at {hour:02d}:00 falls outside the customer's typical activity hours "
                f"({_hour_text(typical_hours)})."
                if time_score > 0
                else f"Transaction at {hour:02d}:00 is within typical activity hours."
            )
            + (" Limited baseline history." if cold else ""),
        ),
    }

    signals = {
        "z": z,
        "new_beneficiary": new_beneficiary,
        "new_device": new_device,
        "cold": cold,
        "quality": quality,
    }
    return {"features": features, "signals": signals}


def _detect_rules(
    features: dict, signals: dict, snap: dict, baseline: dict, network: dict, ml: dict, rules: dict
) -> tuple[list[dict], float, dict]:
    evidence: list[dict] = []
    boost = 0.0
    floors: list[float] = []
    applied: dict[str, bool] = {}

    amount_score = features["amount"]["normalized"]
    freq_score = features["frequency"]["normalized"]
    count_score = features["count"]["normalized"]
    cumulative_score = features["cumulative"]["normalized"]
    beneficiary_score = features["beneficiary"]["normalized"]
    time_score = features["time"]["normalized"]
    p95 = max(float(baseline.get("p95_amount") or 0), 1.0)

    def add(code: str, label: str, detail: str, severity: str, floor: float | None = None, points: float = 0.0):
        nonlocal boost
        entry = {
            "code": code,
            "label": label,
            "detail": detail,
            "severity": severity,
            "feature": "rule",
            "normalized": 1.0 if floor else 0.0,
            "weight": 0.0,
            "contribution": round(points, 1),
        }
        evidence.append(entry)
        applied[code] = True
        if floor:
            floors.append(float(floor))
        if points:
            boost += points

    # Unusually large single transfer relative to personal history
    if amount_score >= 0.85 and float(snap["sum_1h"]) >= 3 * p95:
        add(
            "rule.large_amount",
            "Unusually large transfer for this customer",
            f"{_money(snap['sum_1h'])} is at least 3× the customer's historical 95th percentile "
            f"({_money(p95)}).",
            "critical",
            floor=rules.get("large_amount_floor", 78),
        )

    # Rapid burst / repeated amounts / scaling transfers
    if snap["count_30m"] >= 12 or snap["count_10m"] >= 8:
        add(
            "rule.burst",
            "Rapid transaction burst",
            f"{snap['count_30m']} transactions in 30 minutes and {snap['count_10m']} in 10 minutes.",
            "critical",
            floor=rules.get("burst_floor", 78),
        )
    if snap["same_amount_1h"] >= 8:
        add(
            "rule.same_amount_burst",
            "Repeated same-amount transfers",
            f"{snap['same_amount_1h']} transactions of the same amount within one hour.",
            "critical",
            floor=max(rules.get("burst_floor", 78), 82),
        )
    if snap["different_amount_burst"]:
        add(
            "rule.different_amount_burst",
            "Different-amount transfer burst",
            f"{snap['count_1h']} transfers with {snap['distinct_amounts_1h']} different amounts within one hour.",
            "high",
        )
    if snap["increasing_trend"] and snap["count_1h"] >= 4:
        add(
            "rule.escalating_amounts",
            "Steadily increasing transfer values",
            "Transfer amounts increase steadily within a short window, a pattern consistent with escalation fraud.",
            "medium",
            points=4,
        )
    if (
        cumulative_score >= 0.85
        and freq_score >= 0.45
        and float(snap["sum_1h"]) >= 2 * max(float(baseline.get("hourly_spending_p95") or 0), 1)
    ):
        add(
            "rule.cumulative_spike",
            "Cumulative spending significantly above baseline",
            f"Hourly cumulative spending of {_money(snap['sum_1h'])} materially exceeds the customer's "
            "historical hourly spending pattern.",
            "critical",
            floor=rules.get("cumulative_floor", 72),
        )

    # New-beneficiary risk combination
    if signals["new_beneficiary"] and amount_score >= 0.5 and time_score >= 0.5:
        add(
            "rule.new_beneficiary_combo",
            "New beneficiary with unusual timing and amount",
            "A previously unseen recipient is combined with an unusual amount and an atypical transaction time.",
            "high",
            floor=rules.get("new_beneficiary_floor", 45),
        )

    # Account takeover combination
    if signals["new_device"] and signals["new_beneficiary"] and time_score >= 0.6:
        floor = rules.get("ato_floor", 85)
        if amount_score >= 0.7:
            floor = rules.get("ato_severe_floor", 92)
        add(
            "rule.account_takeover",
            "Account takeover pattern",
            "New device, new beneficiary and atypical transaction time occur together, consistent with account takeover.",
            "critical",
            floor=floor,
        )

    if freq_score >= 0.7 and cumulative_score >= 0.7 and count_score >= 0.7:
        add(
            "rule.velocity_combo",
            "Sustained high-velocity spending",
            "Frequency, transaction count and cumulative spend all deviate strongly from the customer baseline.",
            "critical",
            floor=rules.get("velocity_floor", 88),
        )

    network_score = float(network.get("score", 0))
    if network_score >= 85:
        add(
            "rule.network_high",
            "High-risk relationship network",
            network.get("summary", "Suspicious network relationships were detected."),
            "high",
            points=rules.get("network_boost_85", 15),
        )
    elif network_score >= 70:
        add(
            "rule.network",
            "Elevated relationship network risk",
            network.get("summary", "Suspicious network relationships were detected."),
            "medium",
            points=rules.get("network_boost_70", 10),
        )
    elif network_score >= 25:
        add(
            "rule.network_signal",
            "Relationship network signal",
            network.get("summary", "A relationship-network signal was detected."),
            "medium",
            points=rules.get("network_boost_any", 8),
        )

    if int(baseline.get("prior_fraud_signals") or 0) > 0:
        add(
            "rule.prior_fraud",
            "Previous confirmed fraud outcome",
            f"{baseline['prior_fraud_signals']} prior case(s) ended in rejection or escalation for this customer.",
            "high",
            points=rules.get("prior_fraud_boost", 6),
        )

    if ml.get("available") and ml.get("is_anomaly"):
        points = rules.get("ml_boost", 5)
        if float(ml.get("anomaly_score") or 0) >= 85:
            points = rules.get("ml_boost_extreme", 8)
        add(
            "rule.ml_anomaly",
            "Machine-learning anomaly detected",
            f"Isolation Forest anomaly score {ml.get('anomaly_score')}/100 (supporting signal only).",
            "medium",
            points=points,
        )

    return evidence, boost, {"floors": floors, "applied": applied}


def assess_transaction(
    db: Session,
    txn: Transaction,
    *,
    percent_network: dict | None = None,
    ml_result: dict | None = None,
    persist_profile: bool = True,
) -> dict:
    from app.models import BankAccount

    account = db.get(BankAccount, txn.account_id)
    if account is None:
        raise ValueError("Transaction account not found")
    customer_id = account.customer_profile_id
    baseline = compute_baseline(
        db,
        customer_id,
        as_of=aware(txn.occurred_at),
        exclude_transaction_id=txn.id,
        persist=persist_profile,
    )
    snap = activity_snapshot(db, txn, customer_id)
    policy = get_active_policy(db)
    weights = policy["weights"]
    total = sum(float(v) for v in weights.values()) or 1.0
    weights = {k: float(v) / total for k, v in weights.items()}

    computed = _compute_features(baseline, snap, txn, weights)
    features = computed["features"]
    signals = computed["signals"]
    base_score = sum(f["contribution"] for f in features.values())

    network = percent_network or analyze_transaction_network(db, txn, customer_id)
    ml = ml_result if ml_result is not None else ml_service.infer(db, txn, baseline, snap)
    rules = policy["rules"]

    rule_evidence, boost, rule_meta = _detect_rules(
        features, signals, snap, baseline, network, ml, rules
    )
    score = base_score + boost
    if rule_meta["floors"]:
        score = max(score, max(rule_meta["floors"]))
    score = round(min(100.0, max(0.0, score)), 1)
    classification = classify(score, policy["thresholds"])

    explanations = [
        {
            "code": f"feature.{f['key']}",
            "label": f["label"],
            "detail": f["evidence"],
            "score": f["normalized"],
            "weight": f["weight"],
            "contribution": f["contribution"],
            "severity": f["severity"],
        }
        for f in features.values()
    ] + [
        {
            "code": e["code"],
            "label": e["label"],
            "detail": e["detail"],
            "score": e["normalized"],
            "weight": 0.0,
            "contribution": e["contribution"],
            "severity": e["severity"],
        }
        for e in rule_evidence
    ]

    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    if assessment is None:
        assessment = RiskAssessment(transaction_id=txn.id)
        db.add(assessment)
    else:
        for ev in list(assessment.evidence):
            db.delete(ev)
        db.flush()

    assessment.risk_score = score
    assessment.classification = classification
    assessment.ml_score = ml.get("anomaly_score") if ml.get("available") else None
    assessment.ml_anomaly = ml.get("is_anomaly") if ml.get("available") else None
    assessment.network_score = float(network.get("score", 0))
    assessment.feature_scores = features
    assessment.weights = weights
    assessment.explanations = explanations
    assessment.baseline = {
        "sample_size": baseline.get("sample_size"),
        "median_amount": baseline.get("median_amount"),
        "mean_amount": baseline.get("mean_amount"),
        "p95_amount": baseline.get("p95_amount"),
        "txn_per_hour": baseline.get("txn_per_hour"),
        "txn_per_day": baseline.get("txn_per_day"),
        "hourly_spending_p95": baseline.get("hourly_spending_p95"),
        "daily_spending_p95": baseline.get("daily_spending_p95"),
        "typical_hours": baseline.get("typical_hours"),
        "data_quality": baseline.get("data_quality"),
        "known_beneficiaries": len(baseline.get("known_beneficiaries") or []),
        "prior_fraud_signals": baseline.get("prior_fraud_signals"),
        "period_days": baseline.get("period_days"),
    }
    assessment.confidence = baseline.get("confidence", 0.5)
    assessment.data_quality = baseline.get("data_quality", "limited")
    assessment.policy_version_id = policy.get("id")
    assessment.model_version_id = ml.get("model_version_id")
    assessment.engine_version = ENGINE_VERSION
    assessment.updated_at = datetime.now(timezone.utc)
    db.flush()

    for item in features.values():
        _add_evidence(
            db,
            assessment.id,
            code=f"feature.{item['key']}",
            label=item["label"],
            detail=item["evidence"],
            feature=item["key"],
            raw=item["raw"],
            baseline=item["baseline"],
            normalized=item["normalized"],
            weight=item["weight"],
            contribution=item["contribution"],
            severity=item["severity"],
        )
    for item in rule_evidence:
        _add_evidence(
            db,
            assessment.id,
            code=item["code"],
            label=item["label"],
            detail=item["detail"],
            feature="rule",
            raw=None,
            baseline=None,
            normalized=item["normalized"],
            weight=0.0,
            contribution=item["contribution"],
            severity=item["severity"],
        )
    if ml.get("available"):
        _add_evidence(
            db,
            assessment.id,
            code="ml.isolation_forest",
            label="ML anomaly score",
            detail=(
                f"Isolation Forest model {ml.get('model_version')} anomaly score "
                f"{ml.get('anomaly_score')}/100; anomaly flag: {ml.get('is_anomaly')}."
            ),
            feature="ml",
            raw=float(ml.get("anomaly_score") or 0),
            baseline=None,
            normalized=float(ml.get("anomaly_score") or 0) / 100,
            weight=0.0,
            contribution=0.0,
            severity="medium" if ml.get("is_anomaly") else "info",
        )
    if network.get("evidence"):
        for ev in network["evidence"]:
            _add_evidence(
                db,
                assessment.id,
                code=ev["code"],
                label=ev["label"],
                detail=ev["detail"],
                feature="network",
                raw=float(ev.get("value") or 0),
                baseline=None,
                normalized=0.0,
                weight=0.0,
                contribution=0.0,
                severity=ev.get("severity", "medium"),
            )
    db.flush()

    return {
        "assessment": assessment,
        "features": features,
        "signals": signals,
        "snapshot": snap,
        "network": network,
        "ml": ml,
        "rule_meta": rule_meta,
        "base_score": round(base_score, 1),
        "boosts": round(boost, 1),
        "policy": policy,
        "baseline": baseline,
        "classification": classification,
        "risk_score": score,
    }


def _add_evidence(
    db: Session,
    assessment_id: int,
    *,
    code: str,
    label: str,
    detail: str,
    feature: str,
    raw: float | None,
    baseline: float | None,
    normalized: float,
    weight: float,
    contribution: float,
    severity: str,
) -> None:
    db.add(
        RiskEvidence(
            risk_assessment_id=assessment_id,
            code=code,
            label=label,
            detail=detail,
            feature=feature,
            raw_value=raw,
            baseline_value=baseline,
            normalized_score=normalized,
            weight=weight,
            contribution=contribution,
            severity=severity,
        )
    )


def apply_transaction_status(txn: Transaction, assessment: RiskAssessment, rules: dict) -> None:
    if txn.status in ("rejected", "reported"):
        return
    threshold = float(rules.get("auto_hold_threshold", 70))
    if assessment.risk_score >= threshold:
        txn.status = "held"
    elif txn.status in ("pending", "held"):
        txn.status = "completed"
