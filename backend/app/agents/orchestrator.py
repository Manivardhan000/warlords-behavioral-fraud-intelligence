from __future__ import annotations

import time
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.base import AgentContext, AgentResult
from app.agents.behavioral import BehavioralAnalysisAgent
from app.agents.decision import DecisionSupportAgent
from app.agents.investigation import FraudInvestigationAgent
from app.agents.monitoring import TransactionMonitoringAgent
from app.agents.network_intel import NetworkIntelligenceAgent
from app.config import settings
from app.models import (
    AgentExecution,
    AgentFinding,
    BankAccount,
    CustomerVerification,
    FraudCase,
    RiskAssessment,
    Transaction,
)
from app.services.audit import record_audit
from app.services.baseline import compute_baseline
from app.services.activity import activity_snapshot, aware
from app.services.risk_engine import apply_transaction_status, assess_transaction

CUSTOMER_FACING_REASON = (
    "Your transfer is temporarily under security review because it differs from your usual account activity. "
    "Please complete verification from your security alerts."
)

AGENT_SEQUENCE: list[type] = [
    TransactionMonitoringAgent,
    BehavioralAnalysisAgent,
    NetworkIntelligenceAgent,
    FraudInvestigationAgent,
    DecisionSupportAgent,
]


def serialize_assessment(assessment: RiskAssessment | None) -> dict | None:
    if assessment is None:
        return None
    return {
        "id": assessment.id,
        "transaction_id": assessment.transaction_id,
        "risk_score": assessment.risk_score,
        "classification": assessment.classification,
        "ml_score": assessment.ml_score,
        "ml_anomaly": assessment.ml_anomaly,
        "network_score": assessment.network_score,
        "feature_scores": assessment.feature_scores,
        "weights": assessment.weights,
        "explanations": assessment.explanations,
        "baseline": assessment.baseline,
        "confidence": assessment.confidence,
        "data_quality": assessment.data_quality,
        "policy_version_id": assessment.policy_version_id,
        "model_version_id": assessment.model_version_id,
        "engine_version": assessment.engine_version,
        "created_at": assessment.created_at.isoformat() if assessment.created_at else None,
        "updated_at": assessment.updated_at.isoformat() if assessment.updated_at else None,
        "evidence": [
            {
                "id": ev.id,
                "code": ev.code,
                "label": ev.label,
                "detail": ev.detail,
                "feature": ev.feature,
                "raw_value": ev.raw_value,
                "baseline_value": ev.baseline_value,
                "normalized_score": ev.normalized_score,
                "weight": ev.weight,
                "contribution": ev.contribution,
                "severity": ev.severity,
            }
            for ev in assessment.evidence
        ],
    }


def serialize_case(case: FraudCase | None) -> dict | None:
    if case is None:
        return None
    return {
        "id": case.id,
        "case_ref": case.case_ref,
        "status": case.status,
        "priority": case.priority,
        "risk_score": case.risk_score,
        "assigned_to": case.assigned_to,
        "resolution": case.resolution,
        "resolution_reason": case.resolution_reason,
        "customer_facing_reason": case.customer_facing_reason,
        "source": case.source,
        "created_at": case.created_at.isoformat() if case.created_at else None,
        "updated_at": case.updated_at.isoformat() if case.updated_at else None,
    }


def serialize_execution(execution: AgentExecution) -> dict:
    return {
        "id": execution.id,
        "run_id": execution.run_id,
        "agent_name": execution.agent_name,
        "sequence": execution.sequence,
        "status": execution.status,
        "attempt": execution.attempt,
        "started_at": execution.started_at.isoformat() if execution.started_at else None,
        "finished_at": execution.finished_at.isoformat() if execution.finished_at else None,
        "duration_ms": round(execution.duration_ms, 1),
        "summary": (execution.output or {}).get("summary"),
        "output": execution.output or {},
        "error": execution.error,
    }


class AgentOrchestrator:
    """Runs the five agents in sequence with retries, tracking and deterministic fallbacks."""

    def run(
        self, db: Session, txn: Transaction, *, force: bool = False, actor=None
    ) -> dict:
        if not force:
            cached = self._recent_run(db, txn)
            if cached:
                return cached

        account = db.get(BankAccount, txn.account_id)
        if account is None:
            raise ValueError("Transaction account not found")
        customer_id = account.customer_profile_id
        baseline = compute_baseline(
            db, customer_id, as_of=aware(txn.occurred_at), exclude_transaction_id=txn.id
        )
        snapshot = activity_snapshot(db, txn, customer_id)
        ctx = AgentContext(
            db=db,
            txn=txn,
            customer_id=customer_id,
            baseline=baseline,
            snapshot=snapshot,
        )
        run_id = f"RUN-{uuid.uuid4().hex[:12].upper()}"
        results: dict[str, dict] = {}
        executions: list[AgentExecution] = []

        for idx, agent_cls in enumerate(AGENT_SEQUENCE, start=1):
            agent = agent_cls()
            execution = AgentExecution(
                run_id=run_id,
                transaction_id=txn.id,
                agent_name=agent.name,
                sequence=idx,
                status="running",
                started_at=datetime.now(timezone.utc),
                input_summary={
                    "transaction_id": txn.id,
                    "reference": txn.reference,
                    "amount": float(txn.amount),
                    "customer_profile_id": customer_id,
                },
            )
            db.add(execution)
            db.flush()

            result = self._run_agent(db, agent, ctx, execution)
            ctx.add_result(agent.name, result.to_dict())
            results[agent.name] = result.to_dict()

            execution.status = "completed" if result.status == "completed" else "failed"
            execution.output = result.to_dict()
            execution.error = result.error
            execution.finished_at = datetime.now(timezone.utc)
            if execution.started_at:
                execution.duration_ms = (
                    execution.finished_at - execution.started_at
                ).total_seconds() * 1000
            db.add(
                AgentFinding(
                    execution_id=execution.id,
                    agent_name=agent.name,
                    finding_type=agent.name,
                    summary=result.summary,
                    score=result.score,
                    confidence=result.confidence,
                    evidence=result.evidence,
                )
            )
            executions.append(execution)
            db.flush()

            if agent.name == "network_intelligence":
                ctx.network_result = result.details
                ctx.network_result.setdefault("score", result.score)
                bundle = assess_transaction(
                    db,
                    txn,
                    percent_network={
                        **result.details,
                        "score": result.score,
                        "evidence": result.evidence,
                        "summary": result.summary,
                    },
                )
                ctx.risk_bundle = bundle
                ctx.ml_result = bundle.get("ml")
            elif agent.name == "transaction_monitoring":
                # Risk engine needs network first; nothing to do here yet.
                pass

        bundle = ctx.risk_bundle or assess_transaction(db, txn)
        assessment: RiskAssessment = bundle["assessment"]
        rules = bundle["policy"]["rules"]
        apply_transaction_status(txn, assessment, rules)

        case = self._upsert_case(db, txn, customer_id, assessment, rules)
        if assessment.risk_score >= 90 and case is not None:
            existing_verification = db.scalar(
                select(CustomerVerification).where(
                    CustomerVerification.case_id == case.id,
                    CustomerVerification.status == "requested",
                )
            )
            if existing_verification is None:
                db.add(
                    CustomerVerification(
                        case_id=case.id,
                        transaction_id=txn.id,
                        status="requested",
                        method="in_app_confirmation",
                        requested_by=None,
                    )
                )
                if case.status == "open":
                    case.status = "awaiting_customer"

        decision = results.get("decision_support", {}).get("details", {})
        investigation = results.get("fraud_investigation", {}).get("details", {})
        record_audit(
            db,
            actor,
            "ai.investigation_completed",
            "transaction",
            txn.id,
            after={
                "run_id": run_id,
                "risk_score": assessment.risk_score,
                "classification": assessment.classification,
                "case_id": case.id if case else None,
            },
            reason="Automated five-agent investigation pipeline",
        )
        db.flush()

        return {
            "run_id": run_id,
            "transaction_id": txn.id,
            "cached": False,
            "risk": serialize_assessment(assessment),
            "agents": [serialize_execution(e) for e in executions],
            "decision": decision,
            "investigation": investigation,
            "case": serialize_case(case),
            "transaction_status": txn.status,
        }

    def _run_agent(
        self, db: Session, agent, ctx: AgentContext, execution: AgentExecution
    ) -> AgentResult:
        last_error: str | None = None
        for attempt in range(1, settings.agent_max_retries + 2):
            execution.attempt = attempt
            try:
                return agent.run(ctx)
            except Exception as exc:  # noqa: BLE001 - degraded analysis must not stop monitoring
                last_error = f"{type(exc).__name__}: {exc}"
                db.flush()
        return AgentResult(
            agent=agent.name,
            status="failed",
            score=0,
            confidence=0,
            summary=f"{agent.title} failed after {execution.attempt} attempt(s); deterministic fallback used.",
            evidence=[],
            details={"fallback": True},
            data_quality=ctx.baseline.get("data_quality", "limited"),
            error=last_error,
        )

    def _recent_run(self, db: Session, txn: Transaction) -> dict | None:
        last = db.scalar(
            select(AgentExecution)
            .where(
                AgentExecution.transaction_id == txn.id,
                AgentExecution.agent_name == "decision_support",
                AgentExecution.status == "completed",
            )
            .order_by(AgentExecution.id.desc())
            .limit(1)
        )
        if last is None:
            return None
        finished = last.finished_at or last.created_at
        finished = finished if finished.tzinfo else finished.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - finished > timedelta(minutes=10):
            return None
        assessment = db.scalar(
            select(RiskAssessment).where(RiskAssessment.transaction_id == txn.id)
        )
        case = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id))
        executions = list(
            db.scalars(
                select(AgentExecution)
                .where(AgentExecution.run_id == last.run_id)
                .order_by(AgentExecution.sequence)
            )
        )
        by_name = {e.agent_name: e for e in executions}
        return {
            "run_id": last.run_id,
            "transaction_id": txn.id,
            "cached": True,
            "risk": serialize_assessment(assessment),
            "agents": [serialize_execution(e) for e in executions],
            "decision": (by_name.get("decision_support").output or {}).get("details", {}),
            "investigation": (by_name.get("fraud_investigation").output or {}).get("details", {}),
            "case": serialize_case(case),
            "transaction_status": txn.status,
        }

    def _upsert_case(
        self, db: Session, txn: Transaction, customer_id: int, assessment: RiskAssessment, rules: dict
    ) -> FraudCase | None:
        case = db.scalar(select(FraudCase).where(FraudCase.transaction_id == txn.id))
        threshold = float(rules.get("auto_case_threshold", 70))
        network_threshold = float(rules.get("network_case_threshold", 35))
        should_create = assessment.risk_score >= threshold or (
            assessment.network_score >= network_threshold and assessment.risk_score >= 30
        )
        if case is None:
            if not should_create:
                return None
            case = FraudCase(
                case_ref=f"CASE-{txn.id:05d}",
                transaction_id=txn.id,
                customer_profile_id=customer_id,
                status="open",
                priority=(
                    "critical"
                    if assessment.classification == "critical"
                    else "high"
                    if assessment.classification == "high"
                    else "medium"
                ),
                risk_score=assessment.risk_score,
                customer_facing_reason=(
                    CUSTOMER_FACING_REASON if assessment.risk_score >= threshold else ""
                ),
                source="ai_pipeline",
            )
            db.add(case)
            db.flush()
            return case
        case.risk_score = max(case.risk_score, assessment.risk_score)
        if assessment.classification in ("high", "critical") and case.priority in ("low", "medium"):
            case.priority = "high" if assessment.classification == "high" else "critical"
        if assessment.risk_score >= threshold and not case.customer_facing_reason:
            case.customer_facing_reason = CUSTOMER_FACING_REASON
        return case


orchestrator = AgentOrchestrator()
