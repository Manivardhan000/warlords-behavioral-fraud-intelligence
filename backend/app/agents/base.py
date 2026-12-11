from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.models import Transaction


@dataclass
class AgentContext:
    db: Session
    txn: Transaction
    customer_id: int
    baseline: dict
    snapshot: dict
    results: dict[str, dict] = field(default_factory=dict)
    risk_bundle: dict | None = None
    network_result: dict | None = None
    ml_result: dict | None = None

    def add_result(self, name: str, result: dict) -> None:
        self.results[name] = result


@dataclass
class AgentResult:
    agent: str
    status: str
    score: float
    confidence: float
    summary: str
    evidence: list[dict] = field(default_factory=list)
    details: dict = field(default_factory=dict)
    data_quality: str = "limited"
    error: str | None = None

    def to_dict(self) -> dict:
        return {
            "agent": self.agent,
            "status": self.status,
            "score": round(float(self.score), 1),
            "confidence": round(float(self.confidence), 2),
            "summary": self.summary,
            "evidence": self.evidence,
            "details": self.details,
            "data_quality": self.data_quality,
            "error": self.error,
        }


class BaseAgent:
    name: str = "agent"
    title: str = "Agent"
    description: str = ""

    def run(self, ctx: AgentContext) -> AgentResult:  # pragma: no cover - interface
        raise NotImplementedError


def evidence(
    code: str, label: str, detail: str, severity: str = "medium", value: Any = None
) -> dict:
    return {
        "code": code,
        "label": label,
        "detail": detail,
        "severity": severity,
        "value": value,
    }
