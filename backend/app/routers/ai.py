from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.behavioral import BehavioralAnalysisAgent
from app.agents.decision import DecisionSupportAgent
from app.agents.investigation import FraudInvestigationAgent
from app.agents.monitoring import TransactionMonitoringAgent
from app.agents.network_intel import NetworkIntelligenceAgent
from app.agents.orchestrator import (
    orchestrator,
    serialize_assessment,
    serialize_case,
    serialize_execution,
)
from app.config import settings
from app.db import get_db
from app.deps import staff_only
from app.models import AgentExecution, FraudCase, RiskAssessment, Transaction, User
from app.serializers import iso, transaction_out
from app.services import llm

router = APIRouter(prefix="/api/ai", tags=["ai"])

AGENTS = [
    TransactionMonitoringAgent(),
    BehavioralAnalysisAgent(),
    NetworkIntelligenceAgent(),
    FraudInvestigationAgent(),
    DecisionSupportAgent(),
]


@router.post("/investigate/{transaction_id}")
def investigate(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(staff_only),
    force: bool = Query(False),
):
    txn = db.get(Transaction, transaction_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    result = orchestrator.run(db, txn, force=force, actor=user)
    db.commit()
    return result


@router.get("/investigations/{run_id}")
def investigation(run_id: str, db: Session = Depends(get_db), _: User = Depends(staff_only)):
    executions = list(
        db.scalars(
            select(AgentExecution)
            .where(AgentExecution.run_id == run_id)
            .order_by(AgentExecution.sequence)
        )
    )
    if not executions:
        raise HTTPException(status_code=404, detail="Investigation run not found")
    txn = db.get(Transaction, executions[0].transaction_id)
    assessment = db.scalar(
        select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
    ) if txn else None
    case = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id)) if txn else None
    by_name = {e.agent_name: e for e in executions}
    return {
        "run_id": run_id,
        "transaction": transaction_out(txn) if txn else None,
        "assessment": serialize_assessment(assessment),
        "agents": [serialize_execution(e) for e in executions],
        "investigation": (by_name.get("fraud_investigation").output or {}).get("details", {})
        if by_name.get("fraud_investigation")
        else {},
        "decision": (by_name.get("decision_support").output or {}).get("details", {})
        if by_name.get("decision_support")
        else {},
        "case": serialize_case(case),
    }


@router.get("/agents/status")
def agents_status(db: Session = Depends(get_db), _: User = Depends(staff_only)):
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    recent = list(
        db.scalars(
            select(AgentExecution)
            .where(AgentExecution.created_at >= since)
            .order_by(AgentExecution.id.desc())
            .limit(200)
        )
    )
    items = []
    for agent in AGENTS:
        runs = [r for r in recent if r.agent_name == agent.name]
        completed = [r for r in runs if r.status == "completed"]
        failed = [r for r in runs if r.status == "failed"]
        durations = [r.duration_ms for r in completed]
        last = runs[0] if runs else None
        items.append(
            {
                "name": agent.name,
                "title": agent.title,
                "description": agent.description,
                "status": "healthy" if not failed else "degraded",
                "executions_24h": len(runs),
                "completed_24h": len(completed),
                "failures_24h": len(failed),
                "avg_duration_ms": round(sum(durations) / len(durations), 1) if durations else 0,
                "last_run": {
                    "id": last.id,
                    "status": last.status,
                    "at": iso(last.finished_at or last.started_at),
                    "transaction_id": last.transaction_id,
                    "summary": (last.output or {}).get("summary"),
                }
                if last
                else None,
            }
        )
    latest_runs = []
    seen_runs = set()
    for execution in recent:
        if execution.run_id in seen_runs:
            continue
        seen_runs.add(execution.run_id)
        latest_runs.append(
            {
                "run_id": execution.run_id,
                "transaction_id": execution.transaction_id,
                "latest_agent": execution.agent_name,
                "status": execution.status,
                "at": iso(execution.finished_at or execution.started_at),
            }
        )
        if len(latest_runs) >= 6:
            break
    return {
        "agents": items,
        "pipeline": [a.name for a in AGENTS],
        "data_source": "live execution records",
        "orchestrator": {
            "timeout_seconds": settings.agent_timeout_seconds,
            "max_retries": settings.agent_max_retries,
            "duplicate_guard_minutes": 10,
        },
        "llm": {"configured": llm.available(), "provider": settings.llm_provider},
        "recent_runs": latest_runs,
    }
