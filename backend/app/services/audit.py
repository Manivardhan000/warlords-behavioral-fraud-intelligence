from sqlalchemy.orm import Session

from app.models import AuditLog, User


def record_audit(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str = "",
    entity_id: str | int = "",
    before: dict | None = None,
    after: dict | None = None,
    reason: str = "",
    ip_address: str = "",
) -> AuditLog:
    log = AuditLog(
        actor_id=actor.id if actor else None,
        actor_username=actor.username if actor else "system",
        actor_role=actor.role.name if actor else "system",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        before=before,
        after=after,
        reason=reason,
        ip_address=ip_address,
    )
    db.add(log)
    return log
