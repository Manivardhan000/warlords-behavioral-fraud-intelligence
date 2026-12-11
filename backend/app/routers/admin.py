from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.deps import admin_only, client_ip
from app.models import (
    AgentExecution,
    AuditLog,
    BankAccount,
    CustomerProfile,
    FraudCase,
    ModelVersion,
    RiskAssessment,
    RiskPolicyVersion,
    Role,
    Transaction,
    User,
)
from app.schemas import DemoResetRequest, PolicyUpdate, UserCreate, UserPatch
from app.security import hash_password
from app.serializers import iso, user_out
from app.services import llm
from app.services.audit import record_audit
from app.services.seed import reset_and_seed

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/overview")
def overview(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=14)
    users = list(db.scalars(select(User)))
    role_counts = Counter(u.role.name for u in users)
    active = sum(1 for u in users if u.is_active)
    txns = list(db.scalars(select(Transaction).where(Transaction.occurred_at >= since)))
    all_txns = db.scalar(select(func.count()).select_from(Transaction)) or 0
    assessments = list(db.scalars(select(RiskAssessment)))
    class_counts = Counter(a.classification for a in assessments)
    volume = sum(float(t.amount) for t in txns if t.direction == "debit")
    cases_open = db.scalar(
        select(func.count()).select_from(FraudCase).where(FraudCase.status != "resolved")
    ) or 0
    cases_resolved = db.scalar(
        select(func.count()).select_from(FraudCase).where(FraudCase.status == "resolved")
    ) or 0
    executions_24h = db.scalar(
        select(func.count())
        .select_from(AgentExecution)
        .where(AgentExecution.created_at >= now - timedelta(hours=24))
    ) or 0
    failures_24h = db.scalar(
        select(func.count())
        .select_from(AgentExecution)
        .where(
            AgentExecution.created_at >= now - timedelta(hours=24),
            AgentExecution.status == "failed",
        )
    ) or 0

    day_buckets: dict[str, dict] = {}
    risk_by_txn = {a.transaction_id: a for a in assessments}
    for i in range(13, -1, -1):
        day = (now - timedelta(days=i)).strftime("%Y-%m-%d")
        day_buckets[day] = {"date": day, "volume": 0.0, "count": 0, "flagged": 0}
    for t in txns:
        day = (t.occurred_at if t.occurred_at.tzinfo else t.occurred_at.replace(tzinfo=timezone.utc)).strftime("%Y-%m-%d")
        if day in day_buckets:
            if t.direction == "debit":
                day_buckets[day]["volume"] += float(t.amount)
            day_buckets[day]["count"] += 1
            a = risk_by_txn.get(t.id)
            if a and a.classification in ("medium", "high", "critical"):
                day_buckets[day]["flagged"] += 1

    policy = db.scalar(
        select(RiskPolicyVersion)
        .where(RiskPolicyVersion.is_active.is_(True))
        .order_by(RiskPolicyVersion.version.desc())
    )
    model = db.scalar(
        select(ModelVersion).where(ModelVersion.is_active.is_(True)).order_by(ModelVersion.id.desc())
    )
    recent_audit = list(
        db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(8))
    )
    return {
        "users": {
            "total": len(users),
            "active": active,
            "roles": dict(role_counts),
        },
        "transactions": {"total": all_txns, "volume_last_14d": round(volume, 2)},
        "risk": {
            "distribution": {
                "low": class_counts.get("low", 0),
                "medium": class_counts.get("medium", 0),
                "high": class_counts.get("high", 0),
                "critical": class_counts.get("critical", 0),
            },
            "assessed": len(assessments),
        },
        "cases": {"open": cases_open, "resolved": cases_resolved},
        "agents": {"executions_24h": executions_24h, "failures_24h": failures_24h},
        "daily": list(day_buckets.values()),
        "policy": {
            "version": policy.version if policy else None,
            "updated_at": iso(policy.created_at) if policy else None,
        },
        "model": {
            "version": model.version if model else None,
            "trained_at": iso(model.trained_at) if model else None,
            "metrics": model.metrics if model else None,
        },
        "llm": {"configured": llm.available(), "provider": settings.llm_provider},
        "recent_audit": [
            {
                "id": a.id,
                "action": a.action,
                "actor": a.actor_username,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "created_at": iso(a.created_at),
            }
            for a in recent_audit
        ],
    }


@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(admin_only),
    role: str | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    query = select(User)
    if role:
        query = query.join(Role).where(Role.name == role)
    if q:
        pattern = f"%{q.strip()}%"
        query = query.where(or_(User.username.ilike(pattern), User.full_name.ilike(pattern), User.email.ilike(pattern)))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(
        query.order_by(User.id).offset((page - 1) * page_size).limit(page_size)
    ).all()
    items = []
    for user in rows:
        item = user_out(user)
        if user.customer_profile:
            item["customer_ref"] = user.customer_profile.customer_ref
            item["segment"] = user.customer_profile.segment
        items.append(item)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/users", status_code=201)
def create_user(
    body: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    if db.scalar(select(User).where(User.username == body.username)):
        raise HTTPException(status_code=409, detail="Username already exists")
    role = db.scalar(select(Role).where(Role.name == body.role))
    if role is None:
        raise HTTPException(status_code=400, detail="Unknown role")
    user = User(
        username=body.username,
        password_hash=hash_password(body.password),
        full_name=body.full_name,
        email=body.email,
        role_id=role.id,
    )
    db.add(user)
    db.flush()
    if body.role == "customer":
        next_id = (db.scalar(select(func.max(CustomerProfile.id))) or 1000) + 1
        profile = CustomerProfile(
            user_id=user.id,
            customer_ref=f"CUST-{next_id}",
            segment="retail",
        )
        db.add(profile)
        db.flush()
        db.add(
            BankAccount(
                customer_profile_id=profile.id,
                account_number=f"WL00{100000 + next_id}",
                account_type="savings",
                balance=body.initial_deposit,
            )
        )
    record_audit(
        db,
        admin,
        "admin.user_created",
        "user",
        user.id,
        after={"username": user.username, "role": body.role},
        reason="Administrator created account",
        ip_address=client_ip(request),
    )
    db.commit()
    result = user_out(user)
    return result


@router.patch("/users/{user_id}")
def patch_user(
    user_id: int,
    body: UserPatch,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id and body.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account")
    before = user_out(user)
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.full_name:
        user.full_name = body.full_name
    if body.password:
        user.password_hash = hash_password(body.password)
    after = user_out(user)
    record_audit(
        db,
        admin,
        "admin.user_updated",
        "user",
        user.id,
        before=before,
        after=after,
        reason=body.reason,
        ip_address=client_ip(request),
    )
    db.commit()
    return after


@router.get("/audit")
def audit_logs(
    db: Session = Depends(get_db),
    _: User = Depends(admin_only),
    action: str | None = None,
    actor: str | None = None,
    entity_type: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
):
    query = select(AuditLog)
    if action:
        query = query.where(AuditLog.action.ilike(f"%{action}%"))
    if actor:
        query = query.where(AuditLog.actor_username.ilike(f"%{actor}%"))
    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(
        query.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {
        "items": [
            {
                "id": a.id,
                "actor": a.actor_username,
                "actor_role": a.actor_role,
                "action": a.action,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "before": a.before,
                "after": a.after,
                "reason": a.reason,
                "ip_address": a.ip_address,
                "created_at": iso(a.created_at),
            }
            for a in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/risk-policies")
def risk_policies(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    active = db.scalar(
        select(RiskPolicyVersion)
        .where(RiskPolicyVersion.is_active.is_(True))
        .order_by(RiskPolicyVersion.version.desc())
    )
    history = list(
        db.scalars(select(RiskPolicyVersion).order_by(RiskPolicyVersion.version.desc()).limit(20))
    )

    def serialize(p: RiskPolicyVersion) -> dict:
        return {
            "id": p.id,
            "version": p.version,
            "weights": p.weights,
            "thresholds": p.thresholds,
            "rules": p.rules,
            "reason": p.reason,
            "is_active": p.is_active,
            "created_by": p.created_by,
            "created_at": iso(p.created_at),
        }

    return {
        "active": serialize(active) if active else None,
        "history": [serialize(p) for p in history],
    }


@router.put("/risk-policies")
def update_policy(
    body: PolicyUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    current = db.scalar(
        select(RiskPolicyVersion)
        .where(RiskPolicyVersion.is_active.is_(True))
        .order_by(RiskPolicyVersion.version.desc())
    )
    before = (
        {"weights": current.weights, "thresholds": current.thresholds, "rules": current.rules}
        if current
        else None
    )
    if current:
        current.is_active = False
    max_version = db.scalar(select(func.max(RiskPolicyVersion.version))) or 0
    policy = RiskPolicyVersion(
        version=max_version + 1,
        weights=body.weights,
        thresholds=body.thresholds,
        rules={k: float(v) for k, v in body.rules.items()},
        reason=body.reason,
        created_by=admin.id,
        is_active=True,
    )
    db.add(policy)
    record_audit(
        db,
        admin,
        "policy.updated",
        "risk_policy",
        policy.version,
        before=before,
        after={"weights": body.weights, "thresholds": body.thresholds, "rules": body.rules},
        reason=body.reason,
        ip_address=client_ip(request),
    )
    db.commit()
    return {
        "version": policy.version,
        "weights": policy.weights,
        "thresholds": policy.thresholds,
        "rules": policy.rules,
        "reason": policy.reason,
    }


@router.post("/demo/reset")
def demo_reset(
    body: DemoResetRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    if not settings.demo_reset_enabled:
        raise HTTPException(status_code=403, detail="Demo reset is disabled")
    if body.confirm.strip() != "RESET DEMO DATA":
        raise HTTPException(status_code=400, detail='Type "RESET DEMO DATA" to confirm')
    summary = reset_and_seed(db)
    db.expire_all()
    return {"ok": True, "summary": summary, "reset_by": admin.username}
