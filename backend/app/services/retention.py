"""Closure auditing and the 30-day request-summary retention cleanup."""

from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from sqlalchemy import delete, exists, select
from sqlalchemy.orm import Session

from app.models import (
    AssistanceRequest,
    AuditEvent,
    RequestPrivateDetails,
    RequestVolunteerExclusion,
    VolunteerAssignment,
)

CLOSED_STATUSES = ("completed", "rejected", "cancelled")
ClosureType = Literal["completed", "rejected", "cancelled"]
RETENTION_DAYS = 30


def audit_and_remove_operational_details(
    db: Session,
    request_id: UUID,
    event_type: ClosureType,
    occurred_at: datetime,
) -> None:
    """Record a minimal closure event, then remove private and assignment details."""
    db.add(AuditEvent(request_id=request_id, event_type=event_type, occurred_at=occurred_at))
    db.flush()
    db.execute(delete(RequestPrivateDetails).where(RequestPrivateDetails.request_id == request_id))
    db.execute(delete(VolunteerAssignment).where(VolunteerAssignment.request_id == request_id))
    db.execute(
        delete(RequestVolunteerExclusion).where(RequestVolunteerExclusion.request_id == request_id)
    )


def cleanup_expired_records(
    db: Session, *, now: datetime | None = None
) -> tuple[int, int]:
    """Delete audited closed request summaries and audit events after 30 days."""
    current_time = now or datetime.now(timezone.utc)
    cutoff = current_time - timedelta(days=RETENTION_DAYS)
    has_audit_event = exists(
        select(AuditEvent.id).where(AuditEvent.request_id == AssistanceRequest.id)
    )
    expired_request_ids = list(
        db.scalars(
            select(AssistanceRequest.id).where(
                AssistanceRequest.status.in_(CLOSED_STATUSES),
                AssistanceRequest.closed_at.is_not(None),
                AssistanceRequest.closed_at <= cutoff,
                has_audit_event,
            )
        )
    )
    if expired_request_ids:
        db.execute(
            delete(AssistanceRequest).where(AssistanceRequest.id.in_(expired_request_ids))
        )
    expired_events = db.execute(delete(AuditEvent).where(AuditEvent.occurred_at <= cutoff))
    db.commit()
    return len(expired_request_ids), max(expired_events.rowcount or 0, 0)
