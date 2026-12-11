"""Authenticated coordinator notification inbox."""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_db
from app.api.coordinator import current_coordinator
from app.models import AssistanceRequest, CoordinatorNotification, UserAccount

router = APIRouter(prefix="/coordinator/notifications", tags=["coordinator notifications"])


class CoordinatorNotificationView(BaseModel):
    id: UUID
    request_id: UUID
    request_title: str
    event_type: str
    message: str
    created_at: datetime
    read_at: datetime | None


def notification_view(
    notification: CoordinatorNotification, request: AssistanceRequest
) -> CoordinatorNotificationView:
    return CoordinatorNotificationView(
        id=notification.id,
        request_id=request.id,
        request_title=request.title,
        event_type=notification.event_type,
        message=f'A new public request, “{request.title}”, is available for your organization to claim.',
        created_at=notification.created_at,
        read_at=notification.read_at,
    )


@router.get("", response_model=list[CoordinatorNotificationView])
def list_notifications(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
    unread_only: bool = False,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[CoordinatorNotificationView]:
    query = (
        select(CoordinatorNotification, AssistanceRequest)
        .join(AssistanceRequest, AssistanceRequest.id == CoordinatorNotification.request_id)
        .where(CoordinatorNotification.recipient_user_account_id == coordinator.id)
        .order_by(CoordinatorNotification.created_at.desc(), CoordinatorNotification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    if unread_only:
        query = query.where(CoordinatorNotification.read_at.is_(None))
    return [notification_view(note, request) for note, request in db.execute(query)]


@router.patch("/{notification_id}/read", response_model=CoordinatorNotificationView)
def mark_notification_read(
    notification_id: UUID,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> CoordinatorNotificationView:
    notification = db.scalar(
        select(CoordinatorNotification)
        .where(
            CoordinatorNotification.id == notification_id,
            CoordinatorNotification.recipient_user_account_id == coordinator.id,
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
