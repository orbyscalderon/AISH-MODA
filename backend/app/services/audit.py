import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_log import AdminAuditLog


def log_admin_action(
    db: AsyncSession,
    admin_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: str | uuid.UUID | None = None,
    details: dict | None = None,
) -> None:
    """Queues an audit row on the given session - caller's own commit persists it,
    so this never needs (or risks) a commit of its own mid-request."""
    db.add(
        AdminAuditLog(
            admin_id=admin_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            details=details,
        )
    )
