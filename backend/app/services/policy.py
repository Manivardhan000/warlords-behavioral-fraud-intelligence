from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import RiskPolicyVersion


def get_active_policy(db: Session) -> dict:
    policy = db.scalar(
        select(RiskPolicyVersion)
        .where(RiskPolicyVersion.is_active.is_(True))
        .order_by(RiskPolicyVersion.version.desc())
    )
    if policy:
        return {
            "id": policy.id,
            "version": policy.version,
            "weights": policy.weights,
            "thresholds": policy.thresholds,
            "rules": policy.rules,
        }
    return {
        "id": None,
        "version": 0,
        "weights": dict(settings.default_weights),
        "thresholds": dict(settings.default_thresholds),
        "rules": dict(settings.default_rules),
    }


def classify(score: float, thresholds: dict) -> str:
    """Map 0-100 score to bands: low 0-34, medium 35-69, high 70-89, critical 90-100."""
    if score >= thresholds.get("high", 90):
        return "critical"
    if score >= thresholds.get("medium", 70):
        return "high"
    if score >= thresholds.get("low", 35):
        return "medium"
    return "low"
