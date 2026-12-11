from __future__ import annotations

import csv
import io
from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.agents.orchestrator import serialize_assessment, serialize_case, serialize_execution
from app.db import get_db
from app.deps import client_ip, employee_only
from app.models import (
    AgentExecution,
    BankAccount,
    BehavioralProfile,
    Beneficiary,
    CaseAssignment,
    CustomerProfile,
    CustomerVerification,
    FraudCase,
    InvestigationNote,
    RiskAssessment,
    Role,
    Transaction,
    User,
)
from app.schemas import (
    CaseAssign,
    CaseCreate,
    CaseEscalate,
    CaseNoteCreate,
    CaseReview,
    VerificationRequest,
)
from app.serializers import (
    beneficiary_out,
    case_out,
    iso,
    transaction_out,
    user_out,
)
from app.services.activity import aware
from app.services.audit import record_audit
from app.services.baseline import compute_baseline
from app.services.network import customer_network_summary

router = APIRouter(prefix="/api/employee", tags=["employee"])

RISK_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _latest_executions(db: Session, transaction_id: int) -> list[AgentExecution]:
    latest = db.scalar(
        select(AgentExecution)
        .where(AgentExecution.transaction_id == transaction_id)
        .order_by(AgentExecution.id.desc())
        .limit(1)
    )
    if latest is None:
        return []
    return list(
        db.scalars(
            select(AgentExecution)
            .where(AgentExecution.run_id == latest.run_id)
            .order_by(AgentExecution.sequence)
        )
    )


def _execution_details(executions: list[AgentExecution], agent_name: str) -> dict:
    for execution in executions:
        if execution.agent_name == agent_name:
            return (execution.output or {}).get("details", {})
    return {}


@router.get("/overview")
def overview(db: Session = Depends(get_db), user: User = Depends(employee_only)):
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=14)
    assessments = list(db.scalars(select(RiskAssessment)))
    classes = Counter(a.classification for a in assessments)
    total_txns = db.scalar(select(func.count()).select_from(Transaction)) or 0
    open_cases = db.scalar(
        select(func.count()).select_from(FraudCase).where(FraudCase.status != "resolved")
    ) or 0
    awaiting = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(FraudCase.status == "awaiting_customer")
    ) or 0
    resolved = db.scalar(
        select(func.count()).select_from(FraudCase).where(FraudCase.status == "resolved")
    ) or 0
    my_open = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(FraudCase.assigned_to == user.id, FraudCase.status != "resolved")
    ) or 0
    held = db.scalar(
        select(func.count()).select_from(Transaction).where(Transaction.status == "held")
    ) or 0

    txns = list(
        db.scalars(
            select(Transaction).where(
                Transaction.occurred_at >= since,
                Transaction.direction == "debit",
                Transaction.status != "rejected",
            )
        )
    )
    risk_by_txn = {a.transaction_id: a for a in assessments}
    daily_map: dict[str, dict] = {}
    for i in range(13, -1, -1):
        day = (now - timedelta(days=i)).strftime("%Y-%m-%d")
        daily_map[day] = {"date": day, "volume": 0.0, "count": 0, "flagged": 0}
    for t in txns:
        day = aware(t.occurred_at).strftime("%Y-%m-%d")
        if day in daily_map:
            daily_map[day]["volume"] += float(t.amount)
            daily_map[day]["count"] += 1
            a = risk_by_txn.get(t.id)
            if a and a.classification in ("medium", "high", "critical"):
                daily_map[day]["flagged"] += 1

    employee_role = db.scalar(select(Role).where(Role.name == "employee"))
    employees = list(db.scalars(select(User).where(User.role_id == employee_role.id))) if employee_role else []
    workload = []
    for emp in employees:
        assigned_open = db.scalar(
            select(func.count())
            .select_from(FraudCase)
            .where(FraudCase.assigned_to == emp.id, FraudCase.status != "resolved")
        ) or 0
        resolved_count = db.scalar(
            select(func.count())
            .select_from(FraudCase)
            .where(FraudCase.assigned_to == emp.id, FraudCase.status == "resolved")
        ) or 0
        workload.append(
            {
                "id": emp.id,
                "name": emp.full_name,
                "username": emp.username,
                "open_cases": assigned_open,
                "resolved_cases": resolved_count,
                "is_me": emp.id == user.id,
            }
        )

    recent = list(
        db.scalars(
            select(Transaction)
            .join(RiskAssessment, RiskAssessment.transaction_id == Transaction.id)
            .where(
                or_(
                    RiskAssessment.classification.in_(["high", "critical"]),
                    RiskAssessment.network_score >= 35,
                )
            )
            .order_by(RiskAssessment.updated_at.desc())
            .limit(6)
        )
    )
    recent_items = []
    for t in recent:
        a = risk_by_txn.get(t.id)
        recent_items.append(transaction_out(t, a, include_customer=True))

    return {
        "stats": {
            "total_transactions": total_txns,
            "flagged_transactions": sum(
                classes.get(k, 0) for k in ("medium", "high", "critical")
            ),
            "critical_alerts": classes.get("critical", 0),
            "high_alerts": classes.get("high", 0),
            "open_cases": open_cases,
            "awaiting_verification": awaiting,
            "resolved_cases": resolved,
            "held_transactions": held,
            "my_open_cases": my_open,
        },
        "risk_distribution": {
            "low": classes.get("low", 0),
            "medium": classes.get("medium", 0),
            "high": classes.get("high", 0),
            "critical": classes.get("critical", 0),
        },
        "daily": list(daily_map.values()),
        "workload": workload,
        "recent_flagged": recent_items,
    }


@router.get("/transactions")
def transactions(
    db: Session = Depends(get_db),
    _: User = Depends(employee_only),
    q: str | None = None,
    risk: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    min_amount: float | None = None,
    max_amount: float | None = None,
    sort: str = "date_desc",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    query = (
        select(Transaction)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .join(CustomerProfile, CustomerProfile.id == BankAccount.customer_profile_id)
        .join(User, User.id == CustomerProfile.user_id)
        .outerjoin(RiskAssessment, RiskAssessment.transaction_id == Transaction.id)
    )
    if q:
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(
                Transaction.reference.ilike(pattern),
                Transaction.counterparty_name.ilike(pattern),
                Transaction.counterparty_account.ilike(pattern),
                BankAccount.account_number.ilike(pattern),
                User.full_name.ilike(pattern),
            )
        )
    if risk:
        if risk == "medium_plus":
            query = query.where(RiskAssessment.classification.in_(["medium", "high", "critical"]))
        elif risk in ("low", "medium", "high", "critical"):
            query = query.where(RiskAssessment.classification == risk)
    if status:
        query = query.where(Transaction.status == status)
    if date_from:
        query = query.where(Transaction.occurred_at >= datetime.fromisoformat(date_from))
    if date_to:
        query = query.where(Transaction.occurred_at <= datetime.fromisoformat(date_to) + timedelta(days=1))
    if min_amount is not None:
        query = query.where(Transaction.amount >= min_amount)
    if max_amount is not None:
        query = query.where(Transaction.amount <= max_amount)

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    order = {
        "amount_desc": Transaction.amount.desc(),
        "amount_asc": Transaction.amount.asc(),
        "date_desc": Transaction.occurred_at.desc(),
        "date_asc": Transaction.occurred_at.asc(),
        "risk_desc": RiskAssessment.risk_score.desc(),
    }.get(sort, Transaction.occurred_at.desc())
    rows = list(
        db.scalars(query.order_by(order).offset((page - 1) * page_size).limit(page_size))
    )
    txn_ids = [t.id for t in rows]
    assess_map = {
        a.transaction_id: a
        for a in db.scalars(
            select(RiskAssessment).where(RiskAssessment.transaction_id.in_(txn_ids))
        )
    }
    items = [
        transaction_out(t, assess_map.get(t.id), include_customer=True) for t in rows
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/transactions/{transaction_id}")
def transaction_detail(
    transaction_id: int, db: Session = Depends(get_db), _: User = Depends(employee_only)
):
    txn = db.get(Transaction, transaction_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    account = txn.account
    customer = account.customer
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    case = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id))
    executions = _latest_executions(db, txn.id)
    network_details = _execution_details(executions, "network_intelligence")
    baseline = compute_baseline(db, customer.id, persist=False)
    history = list(
        db.scalars(
            select(Transaction)
            .where(
                Transaction.account_id == account.id,
                Transaction.direction == "debit",
            )
            .order_by(Transaction.occurred_at.desc())
            .limit(40)
        )
    )
    prior_cases = list(
        db.scalars(
            select(FraudCase)
            .join(Transaction, Transaction.id == FraudCase.transaction_id)
            .join(BankAccount, BankAccount.id == Transaction.account_id)
            .where(BankAccount.customer_profile_id == customer.id)
            .order_by(FraudCase.id.desc())
            .limit(10)
        )
    )
    return {
        "transaction": transaction_out(txn, assessment, include_customer=True),
        "customer": {
            **{
                "id": customer.id,
                "customer_ref": customer.customer_ref,
                "name": customer.user.full_name,
                "email": customer.user.email,
                "phone": customer.phone,
                "city": customer.city,
                "occupation": customer.occupation,
                "segment": customer.segment,
            },
            "account": {
                "account_number": account.account_number,
                "account_type": account.account_type,
                "balance": float(account.balance),
            },
        },
        "beneficiary": beneficiary_out(txn.beneficiary) if txn.beneficiary else None,
        "assessment": serialize_assessment(assessment),
        "baseline": baseline,
        "case": serialize_case(case),
        "agents": [serialize_execution(e) for e in executions],
        "investigation": _execution_details(executions, "fraud_investigation"),
        "decision": _execution_details(executions, "decision_support"),
        "network": {
            "graph": network_details.get("graph", {"nodes": [], "edges": []}),
            "flags": network_details.get("flags", {}),
            "summary": _execution_details(executions, "network_intelligence").get(
                "shared_devices", []
            ),
            "shared_devices": network_details.get("shared_devices", []),
            "mule_beneficiary": network_details.get("mule_beneficiary"),
        },
        "customer_history": [
            {
                "id": h.id,
                "amount": float(h.amount),
                "occurred_at": iso(h.occurred_at),
                "counterparty_name": h.counterparty_name,
                "status": h.status,
            }
            for h in history
        ],
        "customer_cases": [case_out(c) for c in prior_cases],
        "notes": [serialize_note(n) for n in sorted(case.notes, key=lambda n: n.id)]
        if case
        else [],
        "verifications": [
            serialize_verification(v) for v in case.verifications
        ]
        if case
        else [],
    }


@router.get("/cases")
def cases(
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
    status: str | None = None,
    priority: str | None = None,
    mine: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    query = select(FraudCase)
    if status:
        query = query.where(FraudCase.status == status)
    if priority:
        query = query.where(FraudCase.priority == priority)
    if mine:
        query = query.where(FraudCase.assigned_to == user.id)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(
        db.scalars(
            query.order_by(FraudCase.updated_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    employee_map = {
        u.id: u.full_name for u in db.scalars(select(User).where(User.id.in_([r.assigned_to for r in rows if r.assigned_to])))
    } if any(r.assigned_to for r in rows) else {}
    items = []
    for case in rows:
        item = case_out(case)
        item["assignee"] = employee_map.get(case.assigned_to)
        item["transaction"] = transaction_out(case.transaction)
        items.append(item)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


def serialize_note(note: InvestigationNote) -> dict:
    return {
        "id": note.id,
        "note": note.note,
        "author": note.author.full_name if note.author else "System",
        "author_role": note.author.role.name if note.author else "system",
        "created_at": iso(note.created_at),
    }


def serialize_verification(verification: CustomerVerification) -> dict:
    return {
        "id": verification.id,
        "status": verification.status,
        "method": verification.method,
        "customer_response": verification.customer_response,
        "requested_at": iso(verification.requested_at),
        "responded_at": iso(verification.responded_at),
    }


@router.get("/cases/{case_id}")
def case_detail(case_id: int, db: Session = Depends(get_db), _: User = Depends(employee_only)):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    txn = case.transaction
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    executions = _latest_executions(db, txn.id)
    assignee = db.get(User, case.assigned_to) if case.assigned_to else None
    return {
        "case": case_out(case, include_transaction=True),
        "assignee": {"id": assignee.id, "name": assignee.full_name} if assignee else None,
        "customer": {
            "id": txn.account.customer.id,
            "customer_ref": txn.account.customer.customer_ref,
            "name": txn.account.customer.user.full_name,
            "city": txn.account.customer.city,
            "segment": txn.account.customer.segment,
        },
        "assessment": serialize_assessment(assessment),
        "notes": [serialize_note(n) for n in sorted(case.notes, key=lambda n: n.id)],
        "verifications": [serialize_verification(v) for v in case.verifications],
        "assignments": [
            {
                "id": a.id,
                "employee": a.employee.full_name if a.employee else None,
                "assigned_at": iso(a.assigned_at),
                "active": a.active,
            }
            for a in case.assignments
        ],
        "agents": [serialize_execution(e) for e in executions],
        "investigation": _execution_details(executions, "fraud_investigation"),
        "decision": _execution_details(executions, "decision_support"),
    }


@router.post("/cases", status_code=201)
def create_case(
    body: CaseCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    txn = db.get(Transaction, body.transaction_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    existing = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id))
    if existing:
        raise HTTPException(status_code=409, detail="A case already exists for this transaction")
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    score = assessment.risk_score if assessment else 0
    case = FraudCase(
        case_ref=f"CASE-{txn.id:05d}",
        transaction_id=txn.id,
        customer_profile_id=txn.account.customer_profile_id,
        status="open",
        priority=(
            "critical"
            if score >= 90
            else "high"
            if score >= 70
            else "medium"
            if score >= 45
            else "low"
        ),
        risk_score=score,
        source="manual",
    )
    db.add(case)
    record_audit(
        db,
        user,
        "case.created",
        "fraud_case",
        case.case_ref,
        after={"transaction_id": txn.id, "reason": body.reason},
        reason=body.reason,
        ip_address=client_ip(request),
    )
    db.commit()
    return case_out(case)


@router.post("/cases/{case_id}/assign")
def assign_case(
    case_id: int,
    body: CaseAssign,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    employee = db.get(User, body.employee_id)
    if employee is None or employee.role.name != "employee" or not employee.is_active:
        raise HTTPException(status_code=400, detail="Assignee must be an active fraud operations employee")
    before = {"assigned_to": case.assigned_to, "status": case.status}
    for assignment in case.assignments:
        assignment.active = False
    db.add(
        CaseAssignment(
            case_id=case.id,
            employee_id=employee.id,
            assigned_by=user.id,
            active=True,
        )
    )
    case.assigned_to = employee.id
    if case.status == "open":
        case.status = "in_review"
    case.updated_at = datetime.now(timezone.utc)
    record_audit(
        db,
        user,
        "case.assigned",
        "fraud_case",
        case.case_ref,
        before=before,
        after={"assigned_to": employee.id, "status": case.status},
        reason=f"Assigned to {employee.full_name}",
        ip_address=client_ip(request),
    )
    db.commit()
    return {"ok": True, "assigned_to": employee.full_name}


@router.post("/cases/{case_id}/notes")
def add_note(
    case_id: int,
    body: CaseNoteCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    note = InvestigationNote(case_id=case.id, author_id=user.id, note=body.note)
    db.add(note)
    case.updated_at = datetime.now(timezone.utc)
    record_audit(
        db,
        user,
        "case.note_added",
        "fraud_case",
        case.case_ref,
        after={"note": body.note},
        reason="Investigation note",
        ip_address=client_ip(request),
    )
    db.commit()
    return serialize_note(note)


@router.post("/cases/{case_id}/review")
def review_case(
    case_id: int,
    body: CaseReview,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    if case.status == "resolved":
        raise HTTPException(status_code=409, detail="Case is already resolved")
    txn = case.transaction
    account = txn.account
    before = {
        "case_status": case.status,
        "transaction_status": txn.status,
        "balance": float(account.balance),
    }
    if body.decision == "reject":
        if txn.status != "rejected" and txn.direction == "debit":
            account.balance = float(account.balance) + float(txn.amount)
        txn.status = "rejected"
        case.resolution = "rejected"
        case.customer_facing_reason = (
            "This transfer was blocked after review. No funds were sent. Contact support if you have questions."
        )
    else:
        txn.status = "completed"
        case.resolution = "allowed"
        case.customer_facing_reason = (
            "Your transfer has been verified and processed."
        )
    case.status = "resolved"
    case.resolved_at = datetime.now(timezone.utc)
    case.updated_at = datetime.now(timezone.utc)
    case.resolution_reason = body.reason
    case.assigned_to = case.assigned_to or user.id
    for verification in case.verifications:
        if verification.status == "requested":
            verification.status = "completed"
            verification.responded_at = datetime.now(timezone.utc)
            verification.customer_response = "closed_by_analyst"
    db.add(
        InvestigationNote(
            case_id=case.id,
            author_id=user.id,
            note=f"Decision: {body.decision.upper()}. Reason: {body.reason}",
        )
    )
    record_audit(
        db,
        user,
        f"case.{body.decision}",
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
    return {"ok": True, "case": case_out(case), "transaction_status": txn.status}


@router.post("/cases/{case_id}/escalate")
def escalate_case(
    case_id: int,
    body: CaseEscalate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    if case.status == "resolved":
        raise HTTPException(status_code=409, detail="Case is already resolved")
    before = {"status": case.status, "priority": case.priority}
    case.status = "escalated"
    case.priority = "critical"
    case.updated_at = datetime.now(timezone.utc)
    db.add(
        InvestigationNote(
            case_id=case.id,
            author_id=user.id,
            note=f"Escalated: {body.reason}",
        )
    )
    record_audit(
        db,
        user,
        "case.escalated",
        "fraud_case",
        case.case_ref,
        before=before,
        after={"status": case.status, "priority": case.priority},
        reason=body.reason,
        ip_address=client_ip(request),
    )
    db.commit()
    return {"ok": True, "status": case.status, "priority": case.priority}


@router.post("/cases/{case_id}/request-verification")
def request_verification(
    case_id: int,
    body: VerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(employee_only),
):
    case = db.get(FraudCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    pending = db.scalar(
        select(CustomerVerification).where(
            CustomerVerification.case_id == case.id,
            CustomerVerification.status == "requested",
        )
    )
    if pending:
        raise HTTPException(status_code=409, detail="A verification request is already pending")
    verification = CustomerVerification(
        case_id=case.id,
        transaction_id=case.transaction_id,
        status="requested",
        method="in_app_confirmation",
        requested_by=user.id,
    )
    db.add(verification)
    case.status = "awaiting_customer"
    case.customer_facing_reason = (
        "Your transfer is under security review. Please confirm whether you initiated it."
    )
    case.updated_at = datetime.now(timezone.utc)
    record_audit(
        db,
        user,
        "case.verification_requested",
        "fraud_case",
        case.case_ref,
        after={"verification_id": verification.id},
        reason=body.reason or "Customer verification requested",
        ip_address=client_ip(request),
    )
    db.commit()
    return {"ok": True, "verification_id": verification.id, "status": case.status}


@router.get("/customers")
def customers(
    db: Session = Depends(get_db),
    _: User = Depends(employee_only),
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    query = select(CustomerProfile).join(User, User.id == CustomerProfile.user_id)
    if q:
        pattern = f"%{q.strip()}%"
        query = query.where(
            or_(
                User.full_name.ilike(pattern),
                CustomerProfile.customer_ref.ilike(pattern),
                User.email.ilike(pattern),
            )
        )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(
        db.scalars(
            query.order_by(CustomerProfile.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    items = []
    for profile in rows:
        baseline = db.scalar(
            select(BehavioralProfile).where(
                BehavioralProfile.customer_profile_id == profile.id
            )
        )
        last_txn = db.scalar(
            select(Transaction)
            .join(BankAccount, BankAccount.id == Transaction.account_id)
            .where(BankAccount.customer_profile_id == profile.id)
            .order_by(Transaction.occurred_at.desc())
            .limit(1)
        )
        open_cases = db.scalar(
            select(func.count())
            .select_from(FraudCase)
            .where(
                FraudCase.customer_profile_id == profile.id,
                FraudCase.status != "resolved",
            )
        ) or 0
        items.append(
            {
                "id": profile.id,
                "customer_ref": profile.customer_ref,
                "name": profile.user.full_name,
                "city": profile.city,
                "segment": profile.segment,
                "data_quality": baseline.data_quality if baseline else "insufficient",
                "median_amount": baseline.median_amount if baseline else None,
                "open_cases": open_cases,
                "last_activity": iso(last_txn.occurred_at) if last_txn else None,
            }
        )
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/customers/{customer_id}")
def customer_detail(
    customer_id: int, db: Session = Depends(get_db), _: User = Depends(employee_only)
):
    profile = db.get(CustomerProfile, customer_id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    baseline = compute_baseline(db, profile.id, persist=False)
    account_ids = [a.id for a in profile.accounts]
    history = list(
        db.scalars(
            select(Transaction)
            .where(
                Transaction.account_id.in_(account_ids),
                Transaction.direction == "debit",
            )
            .order_by(Transaction.occurred_at.desc())
            .limit(60)
        )
    )
    cases = list(
        db.scalars(
            select(FraudCase)
            .where(FraudCase.customer_profile_id == profile.id)
            .order_by(FraudCase.id.desc())
            .limit(20)
        )
    )
    beneficiaries = list(
        db.scalars(select(Beneficiary).where(Beneficiary.customer_profile_id == profile.id))
    )
    return {
        "customer": {
            "id": profile.id,
            "customer_ref": profile.customer_ref,
            "name": profile.user.full_name,
            "email": profile.user.email,
            "phone": profile.phone,
            "city": profile.city,
            "occupation": profile.occupation,
            "segment": profile.segment,
            "risk_tier": profile.risk_tier,
            "accounts": [
                {
                    "id": a.id,
                    "account_number": a.account_number,
                    "account_type": a.account_type,
                    "balance": float(a.balance),
                    "status": a.status,
                }
                for a in profile.accounts
            ],
        },
        "baseline": baseline,
        "network": customer_network_summary(db, profile.id),
        "history": [
            {
                "id": t.id,
                "amount": float(t.amount),
                "occurred_at": iso(t.occurred_at),
                "counterparty_name": t.counterparty_name,
                "status": t.status,
            }
            for t in reversed(history)
        ],
        "beneficiaries": [beneficiary_out(b) for b in beneficiaries],
        "cases": [case_out(c, include_transaction=True) for c in cases],
    }


@router.get("/reports/summary")
def reports_summary(
    db: Session = Depends(get_db),
    _: User = Depends(employee_only),
    days: int = Query(14, ge=1, le=90),
):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    assessments = list(
        db.scalars(select(RiskAssessment).where(RiskAssessment.updated_at >= since))
    )
    classes = Counter(a.classification for a in assessments)
    cases = list(db.scalars(select(FraudCase).where(FraudCase.updated_at >= since)))
    status_counts = Counter(c.status for c in cases)
    resolved = [c for c in cases if c.status == "resolved"]
    avg_case_hours = 0.0
    durations = [
        (c.resolved_at - c.created_at).total_seconds() / 3600
        for c in resolved
        if c.resolved_at and c.created_at
    ]
    if durations:
        avg_case_hours = round(sum(durations) / len(durations), 1)

    high_risk_rows = db.execute(
        select(RiskAssessment, Transaction, CustomerProfile)
        .join(Transaction, Transaction.id == RiskAssessment.transaction_id)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .join(CustomerProfile, CustomerProfile.id == BankAccount.customer_profile_id)
        .where(
            RiskAssessment.updated_at >= since,
            RiskAssessment.classification.in_(["high", "critical"]),
        )
        .order_by(RiskAssessment.risk_score.desc())
        .limit(8)
    ).all()
    employee_role = db.scalar(select(Role).where(Role.name == "employee"))
    workload = []
    if employee_role:
        for emp in db.scalars(select(User).where(User.role_id == employee_role.id)):
            workload.append(
                {
                    "employee": emp.full_name,
                    "open": db.scalar(
                        select(func.count())
                        .select_from(FraudCase)
                        .where(
                            FraudCase.assigned_to == emp.id,
                            FraudCase.status != "resolved",
                        )
                    )
                    or 0,
                    "resolved": db.scalar(
                        select(func.count())
                        .select_from(FraudCase)
                        .where(
                            FraudCase.assigned_to == emp.id,
                            FraudCase.status == "resolved",
                        )
                    )
                    or 0,
                }
            )
    return {
        "period_days": days,
        "assessed": len(assessments),
        "classification": {
            "low": classes.get("low", 0),
            "medium": classes.get("medium", 0),
            "high": classes.get("high", 0),
            "critical": classes.get("critical", 0),
        },
        "cases": {
            "total": len(cases),
            "by_status": dict(status_counts),
            "resolved": len(resolved),
            "avg_resolution_hours": avg_case_hours,
        },
        "high_risk": [
            {
                "transaction_id": txn.id,
                "reference": txn.reference,
                "customer": profile.user.full_name,
                "customer_ref": profile.customer_ref,
                "amount": float(txn.amount),
                "score": a.risk_score,
                "classification": a.classification,
                "occurred_at": iso(txn.occurred_at),
            }
            for a, txn, profile in high_risk_rows
        ],
        "workload": workload,
    }


@router.get("/reports/export")
def export_report(
    db: Session = Depends(get_db),
    _: User = Depends(employee_only),
    days: int = Query(30, ge=1, le=365),
):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = db.execute(
        select(Transaction, RiskAssessment, CustomerProfile)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .join(CustomerProfile, CustomerProfile.id == BankAccount.customer_profile_id)
        .outerjoin(RiskAssessment, RiskAssessment.transaction_id == Transaction.id)
        .where(Transaction.occurred_at >= since)
        .order_by(Transaction.occurred_at.desc())
    ).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "reference",
            "occurred_at",
            "customer_ref",
            "customer",
            "direction",
            "amount",
            "status",
            "risk_score",
            "classification",
            "network_score",
            "scenario",
        ]
    )
    for txn, assessment, profile in rows:
        writer.writerow(
            [
                txn.reference,
                iso(txn.occurred_at),
                profile.customer_ref,
                profile.user.full_name,
                txn.direction,
                float(txn.amount),
                txn.status,
                assessment.risk_score if assessment else "",
                assessment.classification if assessment else "unassessed",
                assessment.network_score if assessment else "",
                txn.scenario_tag,
            ]
        )
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=warlords-flagged-transactions-{days}d.csv"
        },
    )
