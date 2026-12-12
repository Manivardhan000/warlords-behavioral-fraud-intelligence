from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.agents.orchestrator import serialize_assessment, serialize_execution
from app.db import get_db
from app.deps import client_ip, manager_only
from app.models import FraudCase, InvestigationNote, RiskAssessment, Transaction, User
from app.routers.employee import (
    _execution_details,
    _latest_executions,
    serialize_note,
    serialize_verification,
)
from app.schemas import ManagerDecision
from app.serializers import case_out, iso, transaction_out
from app.services.audit import record_audit
from app.services.explain import explain_flagged

router = APIRouter(prefix="/api/manager", tags=["manager"])

ESCALATION_PREFIX = "Escalated: "
ACTIVE_STATUSES = ("escalated", "under_review")

DECISION_LABELS = {
    "accept": "ACCEPTED (transfer blocked)",
    "decline": "DECLINED (transfer released)",
    "investigate": "INVESTIGATE (kept on hold)",
}


def _escalation_note(case: FraudCase) -> InvestigationNote | None:
    matches = [n for n in case.notes if n.note.startswith(ESCALATION_PREFIX)]
    return max(matches, key=lambda n: n.id) if matches else None


def _escalation_meta(case: FraudCase) -> dict:
    note = _escalation_note(case)
    if note is None:
        return {
            "reason": None,
            "escalated_by": None,
            "escalated_by_role": None,
            "escalated_at": None,
        }
    return {
        "reason": note.note[len(ESCALATION_PREFIX):],
        "escalated_by": note.author.full_name if note.author else "System",
        "escalated_by_role": note.author.role.name if note.author else "system",
        "escalated_at": iso(note.created_at),
    }


def _escalated_case_ids():
    return select(InvestigationNote.case_id).where(
        InvestigationNote.note.startswith(ESCALATION_PREFIX)
    )


def _queue_item(case: FraudCase) -> dict:
    item = case_out(case)
    item["transaction"] = transaction_out(case.transaction)
    item["escalation"] = _escalation_meta(case)
    return item


def _assignee(db: Session, case: FraudCase) -> dict | None:
    if not case.assigned_to:
        return None
    user = db.get(User, case.assigned_to)
    return {"id": user.id, "name": user.full_name} if user else None


@router.get("/overview")
def overview(db: Session = Depends(get_db), user: User = Depends(manager_only)):
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    pending = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(FraudCase.status == "escalated")
    ) or 0
    investigating = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(FraudCase.status == "under_review")
    ) or 0
    decided_today = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(
            FraudCase.status == "resolved",
            FraudCase.resolved_at >= day_start,
            FraudCase.id.in_(_escalated_case_ids()),
        )
    ) or 0
    held_value = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.status == "held"
        )
    ) or 0

    recent = list(
        db.scalars(
            select(FraudCase)
            .where(FraudCase.status == "escalated")
            .order_by(FraudCase.updated_at.desc())
            .limit(5)
        )
    )
    return {
        "pending_escalations": pending,
        "investigating": investigating,
        "decided_today": decided_today,
        "held_value": float(held_value),
        "my_investigations": db.scalar(
            select(func.count())
            .select_from(FraudCase)
            .where(FraudCase.status == "under_review", FraudCase.assigned_to == user.id)
        ) or 0,
        "notifications": [_queue_item(case) for case in recent],
    }


@router.get("/notifications")
def notifications(db: Session = Depends(get_db), _: User = Depends(manager_only)):
    rows = list(
        db.scalars(
            select(FraudCase)
            .where(FraudCase.status == "escalated")
            .order_by(FraudCase.updated_at.desc())
            .limit(20)
        )
    )
    return {"count": len(rows), "items": [_queue_item(case) for case in rows]}


@router.get("/escalations")
def escalations(
    db: Session = Depends(get_db),
    _: User = Depends(manager_only),
    status: str = Query("active"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    query = select(FraudCase).where(
        or_(FraudCase.id.in_(_escalated_case_ids()), FraudCase.status.in_(ACTIVE_STATUSES))
    )
    if status == "active":
        query = query.where(FraudCase.status.in_(ACTIVE_STATUSES))
    elif status in ACTIVE_STATUSES or status == "resolved":
        query = query.where(FraudCase.status == status)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(
        db.scalars(
            query.order_by(FraudCase.updated_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    items = [_queue_item(case) for case in rows]
    for item, case in zip(items, rows):
        item["assignee"] = _assignee(db, case)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/escalations/{case_id}")
def escalation_detail(
    case_id: int, db: Session = Depends(get_db), _: User = Depends(manager_only)
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    escalation = _escalation_meta(case)
    if escalation["reason"] is None and case.status not in ACTIVE_STATUSES:
        raise HTTPException(status_code=404, detail="This case has no escalation record")
    txn = case.transaction
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    serialized = serialize_assessment(assessment)
    executions = _latest_executions(db, txn.id)
    return {
        "case": case_out(case, include_transaction=True),
        "assignee": _assignee(db, case),
        "customer": {
            "id": txn.account.customer.id,
            "customer_ref": txn.account.customer.customer_ref,
            "name": txn.account.customer.user.full_name,
            "city": txn.account.customer.city,
            "segment": txn.account.customer.segment,
        },
        "assessment": serialized,
        "why_flagged": explain_flagged(serialized),
        "escalation": escalation,
        "notes": [serialize_note(n) for n in sorted(case.notes, key=lambda n: n.id)],
        "verifications": [serialize_verification(v) for v in case.verifications],
        "agents": [serialize_execution(e) for e in executions],
        "investigation": _execution_details(executions, "fraud_investigation"),
        "decision": _execution_details(executions, "decision_support"),
    }


@router.post("/escalations/{case_id}/decision")
def decide(
    case_id: int,
    body: ManagerDecision,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(manager_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    if case.status not in ACTIVE_STATUSES:
        raise HTTPException(status_code=409, detail="This escalation has already been decided")

    txn = case.transaction
    account = txn.account
    before = {
        "case_status": case.status,
        "transaction_status": txn.status,
        "balance": float(account.balance),
    }

    if body.decision == "accept":
        if txn.status != "rejected" and txn.direction == "debit":
            account.balance = float(account.balance) + float(txn.amount)
        txn.status = "rejected"
        case.resolution = "rejected"
        case.customer_facing_reason = (
            "This transfer was blocked after manager review. No funds were sent. "
            "Contact support if you have questions."
        )
        case.status = "resolved"
        case.resolved_at = datetime.now(timezone.utc)
    elif body.decision == "decline":
        txn.status = "completed"
        case.resolution = "allowed"
        case.customer_facing_reason = "Your transfer has been verified and processed."
        case.status = "resolved"
        case.resolved_at = datetime.now(timezone.utc)
    else:
        case.status = "under_review"
        case.assigned_to = user.id

    case.updated_at = datetime.now(timezone.utc)
    if body.decision != "investigate":
        case.resolution_reason = body.reason
        case.assigned_to = user.id
        for verification in case.verifications:
            if verification.status == "requested":
                verification.status = "completed"
                verification.responded_at = datetime.now(timezone.utc)
                verification.customer_response = "closed_by_manager"

    note_prefix = "Manager decision" if body.decision != "investigate" else "Manager investigation"
    db.add(
        InvestigationNote(
            case_id=case.id,
            author_id=user.id,
            note=f"{note_prefix}: {DECISION_LABELS[body.decision]}. Reason: {body.reason}",
        )
    )
    record_audit(
        db,
        user,
        f"case.manager_{body.decision}",
        "fraud_case",
        case.case_ref,
        before=before,
        after={
            "case_status": case.status,
            "transaction_status": txn.status,
            "balance": float(account.balance),
        },
        reason=body.reason,
        ip_address=client_ip(request),
    )
    db.commit()
    return {
        "ok": True,
        "decision": body.decision,
        "case": case_out(case, include_transaction=True),
        "transaction_status": txn.status,
        "customer_facing_reason": case.customer_facing_reason,
    }
