from __future__ import annotations

import logging
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.db import get_db
from app.deps import client_ip, get_current_customer, get_current_user
from app.models import (
    BankAccount,
    Beneficiary,
    CustomerProfile,
    CustomerVerification,
    FraudCase,
    InvestigationNote,
    RiskAssessment,
    Transaction,
    User,
    utcnow,
)
from app.schemas import (
    BeneficiaryCreate,
    ReportUnauthorized,
    TransferCreate,
    VerificationRespond,
)
from app.serializers import beneficiary_out, iso, transaction_out
from app.services.audit import record_audit
from app.services.baseline import compute_baseline
from app.services.network import customer_network_summary

router = APIRouter(prefix="/api/customer", tags=["customer"])
logger = logging.getLogger("warlords.customer")

HELD_MESSAGE = (
    "Your transfer is temporarily under security review because it differs from your usual account activity. "
    "Please complete verification from your Security Alerts if one has been requested."
)


def _account(profile: CustomerProfile) -> BankAccount:
    if not profile.accounts:
        raise HTTPException(status_code=404, detail="No bank account found")
    return profile.accounts[0]


@router.get("/profile")
def profile(
    customer: CustomerProfile = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    baseline = compute_baseline(db, customer.id, persist=False)
    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "name": user.full_name,
            "email": user.email,
        },
        "customer": {
            "id": customer.id,
            "customer_ref": customer.customer_ref,
            "phone": customer.phone,
            "city": customer.city,
            "occupation": customer.occupation,
            "segment": customer.segment,
        },
        "accounts": [
            {
                "id": a.id,
                "account_number": a.account_number,
                "account_type": a.account_type,
                "balance": float(a.balance),
                "currency": a.currency,
                "status": a.status,
            }
            for a in customer.accounts
        ],
        "beneficiaries": [beneficiary_out(b) for b in customer.beneficiaries],
        "summary": {
            "median_transfer": baseline.get("median_amount"),
            "typical_hours": baseline.get("typical_hours"),
            "data_quality": baseline.get("data_quality"),
        },
    }


@router.get("/transactions")
def transactions(
    customer: CustomerProfile = Depends(get_current_customer),
    db: Session = Depends(get_db),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    account_ids = [a.id for a in customer.accounts]
    query = select(Transaction).where(Transaction.account_id.in_(account_ids))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(
        db.scalars(
            query.order_by(Transaction.occurred_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    assess_map = {
        a.transaction_id: a
        for a in db.scalars(
            select(RiskAssessment).where(
                RiskAssessment.transaction_id.in_([t.id for t in rows])
            )
        )
    }
    case_map = {
        c.transaction_id: c
        for c in db.scalars(
            select(FraudCase).where(FraudCase.transaction_id.in_([t.id for t in rows]))
        )
    }
    items = []
    for t in rows:
        item = transaction_out(t, assess_map.get(t.id), customer_facing=True)
        case = case_map.get(t.id)
        item["security_note"] = (
            case.customer_facing_reason
            if case and case.customer_facing_reason
            else (HELD_MESSAGE if t.status == "held" else "")
        )
        items.append(item)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/transfers", status_code=201)
def transfer(
    body: TransferCreate,
    request: Request,
    customer: CustomerProfile = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account = _account(customer)
    if account.status != "active":
        raise HTTPException(status_code=400, detail="Account is not active")
    amount = round(float(body.amount), 2)
    if amount > float(account.balance):
        raise HTTPException(status_code=400, detail="Insufficient available balance")

    beneficiary: Beneficiary | None = None
    if body.beneficiary_id:
        beneficiary = db.get(Beneficiary, body.beneficiary_id)
        if beneficiary is None or beneficiary.customer_profile_id != customer.id:
            raise HTTPException(status_code=404, detail="Beneficiary not found")
    elif body.new_beneficiary:
        existing = db.scalar(
            select(Beneficiary).where(
                Beneficiary.customer_profile_id == customer.id,
                Beneficiary.account_number == body.new_beneficiary.account_number,
            )
        )
        if existing:
            beneficiary = existing
        else:
            beneficiary = Beneficiary(
                customer_profile_id=customer.id,
                name=body.new_beneficiary.name,
                account_number=body.new_beneficiary.account_number,
                bank_name=body.new_beneficiary.bank_name,
                nickname="",
                first_seen_at=utcnow(),
                trust_level="new",
            )
            db.add(beneficiary)
            db.flush()
    else:
        raise HTTPException(status_code=400, detail="Select a beneficiary or add a new one")

    device_id = request.headers.get("x-device-id") or f"DEV-CUST-{customer.id:03d}"
    txn = Transaction(
        reference=f"TXN-{utcnow().strftime('%y%m%d')}-{uuid.uuid4().hex[:8].upper()}",
        account_id=account.id,
        beneficiary_id=beneficiary.id,
        direction="debit",
        amount=amount,
        channel="mobile" if request.headers.get("x-client") != "web" else "web",
        status="pending",
        description=body.description or f"Transfer to {beneficiary.name}",
        counterparty_name=beneficiary.name,
        counterparty_account=beneficiary.account_number,
        device_id=device_id,
        ip_address=client_ip(request),
        occurred_at=utcnow(),
        scenario_tag="customer_initiated",
    )
    db.add(txn)
    account.balance = float(account.balance) - amount
    db.flush()

    assessment = None
    try:
        orchestrator.run(db, txn)
        assessment = db.scalar(
            select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
        )
    except Exception:  # noqa: BLE001 - never lose the transaction because AI analysis failed
        logger.exception("Investigation pipeline failed for transfer %s", txn.reference)
        txn.status = "held"
        if not db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id)):
            case = FraudCase(
                case_ref=f"CASE-{txn.id:05d}",
                transaction_id=txn.id,
                customer_profile_id=customer.id,
                status="open",
                priority="high",
                risk_score=0,
                source="system_fallback",
                customer_facing_reason=HELD_MESSAGE,
            )
            db.add(case)
            db.flush()
        decision_message = "manual_review"

    record_audit(
        db,
        user,
        "customer.transfer_created",
        "transaction",
        txn.id,
        after={"amount": amount, "beneficiary": beneficiary.account_number, "status": txn.status},
        reason="Customer-initiated simulated transfer",
        ip_address=client_ip(request),
    )
    db.commit()

    held = txn.status == "held"
    verification = db.scalar(
        select(CustomerVerification)
        .join(FraudCase, FraudCase.id == CustomerVerification.case_id)
        .where(FraudCase.transaction_id == txn.id, CustomerVerification.status == "requested")
    )
    return {
        "transaction": {
            "id": txn.id,
            "reference": txn.reference,
            "amount": float(txn.amount),
            "status": txn.status,
            "occurred_at": iso(txn.occurred_at),
            "beneficiary": beneficiary.name,
        },
        "message": (
            HELD_MESSAGE
            if held
            else "Transfer completed. The recipient is credited in the simulated environment."
        ),
        "under_review": held,
        "verification_requested": verification is not None,
        "risk_band": assessment.classification if assessment else ("high" if held else "low"),
        "decision_source": "ai_pipeline" if assessment else ("fallback" if held else "rules"),
    }


@router.get("/alerts")
def alerts(
    customer: CustomerProfile = Depends(get_current_customer), db: Session = Depends(get_db)
):
    account_ids = [a.id for a in customer.accounts]
    since = datetime.now(timezone.utc) - timedelta(days=45)
    txns = list(
        db.scalars(
            select(Transaction)
            .where(
                Transaction.account_id.in_(account_ids),
                Transaction.occurred_at >= since,
            )
            .order_by(Transaction.occurred_at.desc())
        )
    )
    assess_map = {
        a.transaction_id: a
        for a in db.scalars(
            select(RiskAssessment).where(RiskAssessment.transaction_id.in_([t.id for t in txns]))
        )
    }
    case_map = {
        c.transaction_id: c
        for c in db.scalars(
            select(FraudCase).where(FraudCase.transaction_id.in_([t.id for t in txns]))
        )
    }
    verification_map = {
        v.transaction_id: v
        for v in db.scalars(
            select(CustomerVerification).where(
                CustomerVerification.transaction_id.in_([t.id for t in txns])
            )
        )
    }
    items = []
    for t in txns:
        assessment = assess_map.get(t.id)
        case = case_map.get(t.id)
        held = t.status in ("held", "reported")
        risky = assessment and assessment.classification in ("high", "critical")
        if not held and not risky:
            continue
        items.append(
            {
                "id": t.id,
                "reference": t.reference,
                "amount": float(t.amount),
                "status": t.status,
                "occurred_at": iso(t.occurred_at),
                "recipient": t.counterparty_name,
                "message": (
                    case.customer_facing_reason
                    if case and case.customer_facing_reason
                    else HELD_MESSAGE
                    if held
                    else "This transfer was reviewed for your security. No action is required unless you did not initiate it."
                ),
                "verification": (
                    {
                        "id": verification_map[t.id].id,
                        "status": verification_map[t.id].status,
                    }
                    if t.id in verification_map
                    else None
                ),
                "case_status": case.status if case else None,
            }
        )
    return {"items": items, "total": len(items)}


@router.post("/report-unauthorized", status_code=201)
def report_unauthorized(
    body: ReportUnauthorized,
    request: Request,
    customer: CustomerProfile = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    txn = db.get(Transaction, body.transaction_id)
    if txn is None or txn.account.customer_profile_id != customer.id:
        raise HTTPException(status_code=404, detail="Transaction not found")
    case = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id))
    if case and case.source == "customer_report":
        raise HTTPException(status_code=409, detail="This transaction has already been reported")
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    )
    if case is None:
        case = FraudCase(
            case_ref=f"CASE-{txn.id:05d}",
            transaction_id=txn.id,
            customer_profile_id=customer.id,
            status="escalated",
            priority="critical",
            risk_score=assessment.risk_score if assessment else 90,
            source="customer_report",
            customer_facing_reason="We have received your report and placed this transaction under urgent review.",
        )
        db.add(case)
        db.flush()
    else:
        case.source = "customer_report"
        case.status = "escalated"
        case.priority = "critical"
        case.customer_facing_reason = (
            "We have received your report and placed this transaction under urgent review."
        )
        case.updated_at = datetime.now(timezone.utc)
    if txn.status != "rejected":
        txn.status = "reported"
    note = InvestigationNote(
        case_id=case.id,
        author_id=user.id,
        note=f"Customer reported this transaction as unauthorized: {body.reason}",
    )
    db.add(note)
    record_audit(
        db,
        user,
        "customer.unauthorized_report",
        "transaction",
        txn.id,
        after={"case_id": case.id, "reason": body.reason},
        reason="Customer reported unauthorized transaction",
        ip_address=client_ip(request),
    )
    db.commit()
    return {
        "ok": True,
        "case_id": case.id,
        "case_ref": case.case_ref,
        "message": "Your report has been submitted to the fraud operations team. "
        "The transaction is now under urgent review.",
    }


@router.get("/verifications")
def verifications(
    customer: CustomerProfile = Depends(get_current_customer), db: Session = Depends(get_db)
):
    rows = db.execute(
        select(CustomerVerification, Transaction)
        .join(Transaction, Transaction.id == CustomerVerification.transaction_id)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .where(BankAccount.customer_profile_id == customer.id)
        .order_by(CustomerVerification.id.desc())
        .limit(30)
    ).all()
    return {
        "items": [
            {
                "id": v.id,
                "status": v.status,
                "method": v.method,
                "requested_at": iso(v.requested_at),
                "responded_at": iso(v.responded_at),
                "transaction": {
                    "id": t.id,
                    "reference": t.reference,
                    "amount": float(t.amount),
                    "status": t.status,
                },
            }
            for v, t in rows
        ]
    }


@router.post("/verifications/respond")
def respond_verification(
    body: VerificationRespond,
    request: Request,
    customer: CustomerProfile = Depends(get_current_customer),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verification = db.get(CustomerVerification, body.verification_id)
    if verification is None:
        raise HTTPException(status_code=404, detail="Verification request not found")
    txn = db.get(Transaction, verification.transaction_id)
    if txn is None or txn.account.customer_profile_id != customer.id:
        raise HTTPException(status_code=404, detail="Verification request not found")
    if verification.status != "requested":
        raise HTTPException(status_code=409, detail="This verification request is already closed")
    case = db.get(FraudCase, verification.case_id)
    if body.approved:
        verification.status = "completed"
        verification.customer_response = "confirmed_by_customer"
        verification.responded_at = datetime.now(timezone.utc)
        if case:
            case.status = "in_review"
            case.updated_at = datetime.now(timezone.utc)
        note = "Customer confirmed they initiated this transaction. Analyst review continues."
    else:
        verification.status = "failed"
        verification.customer_response = "denied_by_customer"
        verification.responded_at = datetime.now(timezone.utc)
        if case:
            case.status = "escalated"
            case.priority = "critical"
            case.customer_facing_reason = (
                "You reported this transfer as not initiated by you. Our fraud team is reviewing it urgently."
            )
            case.updated_at = datetime.now(timezone.utc)
        if txn.status not in ("rejected",):
            txn.status = "held"
        note = f"Customer denied initiating this transaction. {body.note}".strip()
    if case:
        db.add(InvestigationNote(case_id=case.id, author_id=user.id, note=note))
    record_audit(
        db,
        user,
        "customer.verification_responded",
        "transaction",
        txn.id,
        after={"verification_id": verification.id, "approved": body.approved},
        reason="Customer responded to verification",
        ip_address=client_ip(request),
    )
    db.commit()
    return {
        "ok": True,
        "status": verification.status,
        "message": (
            "Thank you. Your confirmation has been sent to the fraud team."
            if body.approved
            else "Thank you. The transaction remains on hold and our team is reviewing it urgently."
        ),
    }


@router.get("/beneficiaries")
def beneficiaries(
    customer: CustomerProfile = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Beneficiary).where(Beneficiary.customer_profile_id == customer.id)
    )
    return {"items": [beneficiary_out(b) for b in rows]}


@router.post("/beneficiaries", status_code=201)
def add_beneficiary(
    body: BeneficiaryCreate,
    customer: CustomerProfile = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(Beneficiary).where(
            Beneficiary.customer_profile_id == customer.id,
            Beneficiary.account_number == body.account_number,
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail="Beneficiary already exists")
    beneficiary = Beneficiary(
        customer_profile_id=customer.id,
        name=body.name,
        account_number=body.account_number,
        bank_name=body.bank_name,
        nickname=body.nickname,
        first_seen_at=utcnow(),
        trust_level="new",
    )
    db.add(beneficiary)
    db.commit()
    return beneficiary_out(beneficiary)


@router.delete("/beneficiaries/{beneficiary_id}")
def remove_beneficiary(
    beneficiary_id: int,
    customer: CustomerProfile = Depends(get_current_customer),
    db: Session = Depends(get_db),
):
    beneficiary = db.get(Beneficiary, beneficiary_id)
    if beneficiary is None or beneficiary.customer_profile_id != customer.id:
        raise HTTPException(status_code=404, detail="Beneficiary not found")
    used = db.scalar(
        select(func.count())
        .select_from(Transaction)
        .where(Transaction.beneficiary_id == beneficiary.id)
    ) or 0
    if used:
        raise HTTPException(
            status_code=409,
            detail="This beneficiary is linked to existing transactions and cannot be removed",
        )
    db.delete(beneficiary)
    db.commit()
    return {"ok": True}


@router.get("/insights")
def insights(
    customer: CustomerProfile = Depends(get_current_customer), db: Session = Depends(get_db)
):
    baseline = compute_baseline(db, customer.id, persist=False)
    account_ids = [a.id for a in customer.accounts]
    since = datetime.now(timezone.utc) - timedelta(days=30)
    txns = list(
        db.scalars(
            select(Transaction).where(
                Transaction.account_id.in_(account_ids),
                Transaction.occurred_at >= since,
            )
        )
    )
    assessments = list(
        db.scalars(
            select(RiskAssessment).where(
                RiskAssessment.transaction_id.in_([t.id for t in txns])
            )
        )
    )
    classes = Counter(a.classification for a in assessments)
    network = customer_network_summary(db, customer.id)
    return {
        "baseline": {
            "median_amount": baseline.get("median_amount"),
            "p95_amount": baseline.get("p95_amount"),
            "typical_hours": baseline.get("typical_hours"),
            "data_quality": baseline.get("data_quality"),
            "sample_size": baseline.get("sample_size"),
        },
        "last_30_days": {
            "transactions": len(txns),
            "reviewed": len(assessments),
            "unusual": classes.get("medium", 0) + classes.get("high", 0) + classes.get("critical", 0),
            "spent": round(
                sum(float(t.amount) for t in txns if t.direction == "debit"), 2
            ),
        },
        "network": network,
        "tips": [
            "Transfers outside your usual amount or timing may be reviewed for your security.",
            "Never share one-time passwords or approve transfers you did not initiate.",
            "Report unfamiliar transactions immediately from the Security Alerts page.",
        ],
    }
