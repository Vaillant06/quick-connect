"""Helpers for creating in-platform coordinator and volunteer notifications."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CoordinatorNotification, Organization, UserAccount, VolunteerNotification


def add_public_request_notifications(db: Session, request_id: UUID) -> None:
    """Notify all active coordinators when a public request enters the shared pool."""
    recipient_ids = db.scalars(
        select(UserAccount.id)
        .join(Organization, Organization.id == UserAccount.organization_id)
        .where(
            UserAccount.role == "coordinator",
            UserAccount.is_active.is_(True),
            Organization.is_active.is_(True),
        )
    )
    db.add_all(
        CoordinatorNotification(
            recipient_user_account_id=recipient_id,
            request_id=request_id,
            event_type="public_request_available",
        )
        for recipient_id in recipient_ids
    )


def add_volunteer_notification(
    db: Session,
    recipient_id: UUID,
    request_id: UUID,
    event_type: str,
    invitation_round: int | None = None,
) -> None:
    db.add(
        VolunteerNotification(
            recipient_user_account_id=recipient_id,
            request_id=request_id,
            event_type=event_type,
            invitation_round=invitation_round,
        )
    )
