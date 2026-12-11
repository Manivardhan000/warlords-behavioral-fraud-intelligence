from __future__ import annotations

import math
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score
from sklearn.preprocessing import StandardScaler
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ModelVersion, Transaction
from app.services.activity import activity_snapshot, aware
from app.services.baseline import compute_baseline

FEATURE_NAMES = [
    "amount_ratio",
    "amount_z",
    "freq_1h",
    "count_24h",
    "cum_1h_ratio",
    "beneficiary_new",
    "hour_deviation",
    "interval_log",
    "device_new",
    "night",
    "freq_ratio",
]

MODEL_NAME = "isolation_forest"
MODEL_VERSION = "v1"
FRAUD_SCENARIOS = {
    "large_unusual",
    "high_frequency",
    "same_amount_burst",
    "different_amount_burst",
    "new_beneficiary",
    "odd_hour",
    "cumulative_spend",
    "account_takeover",
    "shared_device",
    "mule_network",
}
NORMAL_SCENARIOS = {"normal", "normal_purchase", "normal_high_value"}

_artifact_cache: dict = {}


def artifact_path() -> Path:
    base = Path(__file__).resolve().parents[2]
    return base / settings.model_artifact_path


def _circular_distance(hour: int, typical_hours: list[int]) -> float:
    if not typical_hours:
        return 0.5
    best = min(min(abs(hour - h), 24 - abs(hour - h)) for h in typical_hours)
    return min(best / 8.0, 1.0)


def feature_vector(txn: Transaction, baseline: dict, snap: dict) -> list[float]:
    amount = float(txn.amount)
    median = float(baseline.get("median_amount") or 0)
    scale = float(baseline.get("robust_scale") or 1)
    hour = int(snap.get("hour", 0))
    interval = snap.get("interval_minutes")
    if interval is None:
        interval = baseline.get("median_interval_minutes") or 1440
    known_beneficiaries = set(baseline.get("known_beneficiaries") or [])
    known_devices = set(baseline.get("known_devices") or [])
    hourly_p95 = max(float(baseline.get("hourly_spending_p95") or 0), median, 1.0)

    return [
        amount / max(median, 1.0),
        (amount - median) / max(scale, 1.0),
        float(snap.get("count_1h", 0)),
        float(snap.get("count_24h", 0)),
        float(snap.get("sum_1h", 0)) / hourly_p95,
        1.0 if txn.counterparty_account and txn.counterparty_account not in known_beneficiaries else 0.0,
        _circular_distance(hour, baseline.get("typical_hours") or []),
        min(math.log1p(max(interval, 0)) / 8.0, 3.0),
        1.0 if txn.device_id and txn.device_id not in known_devices else 0.0,
        1.0 if (hour < 6 or hour >= 23) else 0.0,
        float(snap.get("count_1h", 0)) / max(float(baseline.get("txn_per_hour") or 1), 1.0),
    ]


def _load_artifact() -> dict | None:
    path = artifact_path()
    if not path.exists():
        return None
    mtime = path.stat().st_mtime
    cached = _artifact_cache.get("data")
    if cached and _artifact_cache.get("mtime") == mtime:
        return cached
    data = joblib.load(path)
    _artifact_cache["data"] = data
    _artifact_cache["mtime"] = mtime
    return data


def infer(db: Session, txn: Transaction, baseline: dict, snap: dict | None = None) -> dict:
    artifact = _load_artifact()
    if artifact is None:
        return {"available": False, "reason": "Model artifact not trained yet."}
    if baseline.get("sample_size", 0) < 8:
        return {"available": False, "reason": "Cold-start customer: insufficient history for ML scoring."}
    snap = snap or activity_snapshot(db, txn, baseline["customer_profile_id"])
    vector = np.array([feature_vector(txn, baseline, snap)])
    scaled = artifact["scaler"].transform(vector)
    decision = float(artifact["model"].decision_function(scaled)[0])
    prediction = int(artifact["model"].predict(scaled)[0])
    # decision_function < 0 means anomaly; map to a 0-100 anomaly confidence
    anomaly_score = 100.0 / (1.0 + math.exp(12.0 * decision))
    active = db.scalar(
        select(ModelVersion).where(
            ModelVersion.name == MODEL_NAME,
            ModelVersion.version == MODEL_VERSION,
            ModelVersion.is_active.is_(True),
        )
    )
    return {
        "available": True,
        "is_anomaly": prediction == -1,
        "anomaly_score": round(anomaly_score, 1),
        "decision_value": round(decision, 4),
        "model_version_id": active.id if active else None,
        "model_version": MODEL_VERSION,
    }


def _training_rows(db: Session) -> tuple[list[list[float]], list[Transaction], dict]:
    txns = list(
        db.scalars(
            select(Transaction)
            .where(
                Transaction.direction == "debit",
                Transaction.status.in_(["completed", "held"]),
                Transaction.scenario_tag == "normal",
            )
            .order_by(Transaction.occurred_at.asc())
        )
    )
    by_customer: dict[int, list[Transaction]] = {}
    from app.models import BankAccount

    account_customer = dict(
        db.execute(select(BankAccount.id, BankAccount.customer_profile_id)).all()
    )
    for t in txns:
        cid = account_customer.get(t.account_id)
        if cid:
            by_customer.setdefault(cid, []).append(t)

    rows: list[list[float]] = []
    used: list[Transaction] = []
    split_times: dict[int, datetime] = {}
    for cid, cust_txns in by_customer.items():
        cust_txns.sort(key=lambda t: aware(t.occurred_at))
        if len(cust_txns) < 15:
            continue
        split_idx = max(5, int(len(cust_txns) * 0.8))
        split_time = aware(cust_txns[split_idx].occurred_at)
        split_times[cid] = split_time
        baseline = compute_baseline(db, cid, as_of=split_time, persist=False)
        for txn in cust_txns[:split_idx]:
            snap = _snapshot_for(db, txn, cid)
            rows.append(feature_vector(txn, baseline, snap))
            used.append(txn)
    return rows, used, split_times


def _snapshot_for(db: Session, txn: Transaction, cid: int) -> dict:
    return activity_snapshot(db, txn, cid)


def train_model(db: Session) -> dict:
    rows, used, _split_times = _training_rows(db)
    if len(rows) < 40:
        return {"trained": False, "reason": f"Only {len(rows)} historical rows available; need at least 40."}

    X = np.array(rows)
    scaler = StandardScaler()
    Xs = scaler.fit_transform(X)
    model = IsolationForest(
        n_estimators=200,
        contamination=0.03,
        random_state=settings.seed,
        n_jobs=1,
    )
    model.fit(Xs)

    path = artifact_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"model": model, "scaler": scaler, "features": FEATURE_NAMES, "version": MODEL_VERSION},
        path,
    )

    metrics = _evaluate(db, scaler, model)
    version = db.scalar(
        select(ModelVersion).where(
            ModelVersion.name == MODEL_NAME, ModelVersion.version == MODEL_VERSION
        )
    )
    if version is None:
        version = ModelVersion(name=MODEL_NAME, version=MODEL_VERSION)
        db.add(version)
    version.algorithm = "IsolationForest"
    version.params = {
        "n_estimators": 200,
        "contamination": 0.03,
        "random_state": settings.seed,
        "features": FEATURE_NAMES,
    }
    version.metrics = metrics
    version.training_rows = len(rows)
    version.artifact_path = str(path)
    version.is_active = True
    version.trained_at = datetime.now(timezone.utc)
    version.notes = (
        "Trained on synthetic historical transactions only. Metrics are a synthetic sanity check, "
        "not evidence of real-world fraud effectiveness."
    )
    db.flush()
    _artifact_cache.clear()
    return {
        "trained": True,
        "rows": len(rows),
        "artifact": str(path),
        "metrics": metrics,
        "version": MODEL_VERSION,
    }


def _evaluate(db: Session, scaler: StandardScaler, model: IsolationForest) -> dict:
    from app.models import BankAccount

    account_customer = dict(
        db.execute(select(BankAccount.id, BankAccount.customer_profile_id)).all()
    )
    normal_txns = list(
        db.scalars(
            select(Transaction).where(
                Transaction.direction == "debit",
                Transaction.scenario_tag == "normal",
                Transaction.status.in_(["completed", "held"]),
            )
        )
    )
    scenario_txns = list(
        db.scalars(
            select(Transaction).where(Transaction.scenario_tag != "normal")
        )
    )

    eval_rows: list[list[float]] = []
    labels: list[int] = []
    sample_ids: list[int] = []
    by_customer: dict[int, list[Transaction]] = {}
    for t in normal_txns:
        cid = account_customer.get(t.account_id)
        if cid:
            by_customer.setdefault(cid, []).append(t)
    for cid, cust_txns in by_customer.items():
        cust_txns.sort(key=lambda t: aware(t.occurred_at))
        holdout = cust_txns[-5:]
        for txn in holdout:
            baseline = compute_baseline(db, cid, as_of=txn.occurred_at, persist=False)
            snap = activity_snapshot(db, txn, cid)
            eval_rows.append(feature_vector(txn, baseline, snap))
            labels.append(0)
            sample_ids.append(txn.id)

    for txn in scenario_txns:
        cid = account_customer.get(txn.account_id)
        if not cid or txn.scenario_tag not in FRAUD_SCENARIOS and txn.scenario_tag not in NORMAL_SCENARIOS:
            continue
        baseline = compute_baseline(db, cid, as_of=txn.occurred_at, persist=False)
        snap = activity_snapshot(db, txn, cid)
        eval_rows.append(feature_vector(txn, baseline, snap))
        labels.append(1 if txn.scenario_tag in FRAUD_SCENARIOS else 0)
        sample_ids.append(txn.id)

    if not eval_rows or sum(labels) == 0:
        return {"note": "Insufficient labelled scenario rows for evaluation."}

    X = scaler.transform(np.array(eval_rows))
    preds = (model.predict(X) == -1).astype(int)
    cm = confusion_matrix(labels, preds, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel().tolist()
    return {
        "evaluation_rows": len(labels),
        "positives": int(sum(labels)),
        "negatives": int(len(labels) - sum(labels)),
        "precision": round(precision_score(labels, preds, zero_division=0), 3),
        "recall": round(recall_score(labels, preds, zero_division=0), 3),
        "f1": round(f1_score(labels, preds, zero_division=0), 3),
        "false_positive_rate": round(fp / (fp + tn), 4) if (fp + tn) else 0.0,
        "detection_rate": round(recall_score(labels, preds, zero_division=0), 3),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "note": "Synthetic labelled scenarios; illustrative only.",
    }
