import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.deps import admin_only
from app.models import (
    AgentExecution,
    BankAccount,
    CustomerProfile,
    FraudCase,
    ModelVersion,
    RiskAssessment,
    Transaction,
    User,
)
from app.services import llm
from app.services.ml import artifact_path

router = APIRouter(prefix="/api", tags=["monitoring"])
START_TIME = time.time()


@router.api_route("/health", methods=["GET", "HEAD"])
def health(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.scalar(select(func.count()).select_from(User))
    except Exception:  # noqa: BLE001
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "ok" if db_ok else "error",
        "environment": settings.environment,
        "llm_provider_configured": llm.available(),
        "ml_model_available": artifact_path().exists(),
        "uptime_seconds": round(time.time() - START_TIME, 1),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/public/overview")
def public_overview(db: Session = Depends(get_db)):
    customers = db.scalar(select(func.count()).select_from(CustomerProfile)) or 0
    transactions = db.scalar(select(func.count()).select_from(Transaction)) or 0
    assessments = db.scalar(select(func.count()).select_from(RiskAssessment)) or 0
    cases = db.scalar(select(func.count()).select_from(FraudCase)) or 0
    scans = db.scalar(select(func.count()).select_from(AgentExecution)) or 0
    return {
        "customers": customers,
        "transactions": transactions,
        "assessments": assessments,
        "cases": cases,
        "agent_executions": scans,
        "agents": 5,
        "data_source": "synthetic",
    }


@router.get("/metrics")
def metrics(db: Session = Depends(get_db), _=Depends(admin_only)):
    now = datetime.now(timezone.utc)
    since = now - timedelta(hours=24)
    total_txns = db.scalar(select(func.count()).select_from(Transaction)) or 0
    held = db.scalar(
        select(func.count()).select_from(Transaction).where(Transaction.status == "held")
    ) or 0
    rejected = db.scalar(
        select(func.count()).select_from(Transaction).where(Transaction.status == "rejected")
    ) or 0
    open_cases = db.scalar(
        select(func.count())
        .select_from(FraudCase)
        .where(FraudCase.status.notin_(["resolved"]))
    ) or 0
    executions_24h = db.scalar(
        select(func.count()).select_from(AgentExecution).where(AgentExecution.created_at >= since)
    ) or 0
    failed_24h = db.scalar(
        select(func.count())
        .select_from(AgentExecution)
        .where(AgentExecution.created_at >= since, AgentExecution.status == "failed")
    ) or 0
    avg_duration = db.scalar(
        select(func.avg(AgentExecution.duration_ms)).where(AgentExecution.created_at >= since)
    )
    total_balance = db.scalar(select(func.sum(BankAccount.balance))) or 0
    model = db.scalar(
        select(ModelVersion).where(ModelVersion.is_active.is_(True)).order_by(ModelVersion.id.desc())
    )
    return {
        "uptime_seconds": round(time.time() - START_TIME, 1),
        "transactions": {"total": total_txns, "held": held, "rejected": rejected},
        "cases": {"open": open_cases},
        "agents": {
            "executions_24h": executions_24h,
            "failures_24h": failed_24h,
            "avg_duration_ms": round(float(avg_duration or 0), 1),
        },
        "deposits_under_monitoring": round(float(total_balance), 2),
        "model": {
            "version": model.version if model else None,
            "trained_at": model.trained_at.isoformat() if model and model.trained_at else None,
            "metrics": model.metrics if model else None,
        },
        "llm": {"configured": llm.available(), "provider": settings.llm_provider},
        "environment": settings.environment,
    }
