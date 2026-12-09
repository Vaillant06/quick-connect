"""Authenticated volunteer notification inbox."""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.assignments import current_volunteer
from app.api.auth import get_db
from app.models import AssistanceRequest, UserAccount, VolunteerNotification

router = APIRouter(prefix="/volunteer/notifications", tags=["volunteer notifications"])

MESSAGES = {
    "invitation": ("New assignment invitation", "You have been invited to help with"),
    "assignment_awarded": ("Assignment accepted", "You are assigned to"),
    "not_selected": ("Invitation closed", "The required volunteers have accepted for"),
    "request_cancelled": ("Request cancelled", "The coordinator cancelled"),
}


class NotificationView(BaseModel):
    id: UUID
    request_id: UUID
    request_title: str
    request_status: str
    event_type: str
    message: str
    invitation_round: int | None
    created_at: datetime
    read_at: datetime | None


def notification_view(
    notification: VolunteerNotification, request: AssistanceRequest
) -> NotificationView:
    _, message = MESSAGES[notification.event_type]
    return NotificationView(
        id=notification.id,
        request_id=request.id,
        request_title=request.title,
        request_status=request.status,
        event_type=notification.event_type,
        message=f"{message} “{request.title}”.",
        invitation_round=notification.invitation_round,
        created_at=notification.created_at,
        read_at=notification.read_at,
    )


@router.get("", response_model=list[NotificationView])
def list_notifications(
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
    unread_only: bool = False,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[NotificationView]:
    query = (
        select(VolunteerNotification, AssistanceRequest)
        .join(AssistanceRequest, AssistanceRequest.id == VolunteerNotification.request_id)
        .where(VolunteerNotification.recipient_user_account_id == volunteer.id)
        .order_by(VolunteerNotification.created_at.desc(), VolunteerNotification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    if unread_only:
        query = query.where(VolunteerNotification.read_at.is_(None))
    return [notification_view(note, request) for note, request in db.execute(query)]


@router.patch("/{notification_id}/read", response_model=NotificationView)
def mark_notification_read(
    notification_id: UUID,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> NotificationView:
    notification = db.scalar(
        select(VolunteerNotification)
        .where(
            VolunteerNotification.id == notification_id,
            VolunteerNotification.recipient_user_account_id == volunteer.id,
        )
        .with_for_update()
    )
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    request = db.get(AssistanceRequest, notification.request_id)
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notification)
    return notification_view(notification, request)
