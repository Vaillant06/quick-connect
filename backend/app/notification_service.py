"""Helpers for creating in-platform volunteer notifications."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models import VolunteerNotification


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
