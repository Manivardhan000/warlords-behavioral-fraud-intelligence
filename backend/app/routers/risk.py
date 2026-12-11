from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.orchestrator import serialize_assessment
from app.db import get_db
from app.deps import staff_only
from app.models import (
    BankAccount,
    CustomerProfile,
    RiskAssessment,
    Transaction,
    User,
)
from app.schemas import AssessRequest
from app.serializers import iso
from app.services.baseline import compute_baseline
from app.services.network import customer_network_summary
from app.services.policy import get_active_policy
from app.services.risk_engine import assess_transaction

router = APIRouter(prefix="/api/risk", tags=["risk"])


@router.post("/assess")
def assess(body: AssessRequest, db: Session = Depends(get_db), _: User = Depends(staff_only)):
    txn = db.get(Transaction, body.transaction_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    bundle = assess_transaction(db, txn)
    db.commit()
    return {
        "assessment": serialize_assessment(bundle["assessment"]),
        "network": {
            "score": bundle["network"].get("score"),
            "summary": bundle["network"].get("summary"),
            "flags": bundle["network"].get("flags"),
            "graph": bundle["network"].get("graph"),
        },
        "ml": bundle["ml"],
    }


@router.get("/transactions/{transaction_id}")
def transaction_risk(
    transaction_id: int, db: Session = Depends(get_db), _: User = Depends(staff_only)
):
    txn = db.get(Transaction, transaction_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    return {"transaction_id": txn.id, "assessment": serialize_assessment(assessment)}


@router.get("/customers/{customer_id}/profile")
def customer_risk_profile(
    customer_id: int, db: Session = Depends(get_db), _: User = Depends(staff_only)
):
    profile = db.get(CustomerProfile, customer_id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    baseline = compute_baseline(db, profile.id, persist=False)
    account_ids = [a.id for a in profile.accounts]
    txns = list(
        db.scalars(
            select(Transaction)
            .where(Transaction.account_id.in_(account_ids))
            .order_by(Transaction.occurred_at.desc())
            .limit(80)
        )
    )
    txn_ids = [t.id for t in txns]
    assessments = list(
        db.scalars(select(RiskAssessment).where(RiskAssessment.transaction_id.in_(txn_ids)))
        if txn_ids
        else []
    )
    a_map = {a.transaction_id: a for a in assessments}
    since = datetime.now(timezone.utc) - timedelta(days=30)
    recent_assessments = [
        a for a in assessments if a.updated_at and a.updated_at >= since
    ]
    return {
        "customer": {
            "id": profile.id,
            "customer_ref": profile.customer_ref,
            "name": profile.user.full_name,
            "segment": profile.segment,
        },
        "baseline": baseline,
        "network": customer_network_summary(db, profile.id),
        "recent_transactions": [
            {
                "id": t.id,
                "reference": t.reference,
                "amount": float(t.amount),
                "direction": t.direction,
                "status": t.status,
                "occurred_at": iso(t.occurred_at),
                "classification": a_map[t.id].classification if t.id in a_map else None,
                "risk_score": a_map[t.id].risk_score if t.id in a_map else None,
            }
            for t in txns[:40]
        ],
        "risk_history": {
            "assessed": len(assessments),
            "last_30_days": len(recent_assessments),
            "high_or_critical": sum(
                1 for a in recent_assessments if a.classification in ("high", "critical")
            ),
        },
        "known_beneficiaries": baseline.get("known_beneficiaries"),
    }


@router.get("/policy")
def active_policy(db: Session = Depends(get_db), _: User = Depends(staff_only)):
    return get_active_policy(db)
