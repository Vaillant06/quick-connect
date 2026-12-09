"""Central public-request pool and permanent organization claim."""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.auth import get_db
from app.api.coordinator import current_coordinator
from app.models import AssistanceRequest, Organization, UserAccount
from app.api.requests import RequestView, request_view

router = APIRouter(prefix="/organizations", tags=["organization requests"])


def require_active_organization(db: Session, coordinator: UserAccount) -> Organization:
    organization = db.scalar(
        select(Organization).where(
            Organization.id == coordinator.organization_id,
            Organization.is_active.is_(True),
        )
    )
    if organization is None:
        raise HTTPException(status_code=403, detail="Coordinator organization is inactive")
    return organization


@router.get("/central-requests", response_model=list[RequestView])
def list_central_requests(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[RequestView]:
    require_active_organization(db, coordinator)
    requests = db.scalars(
        select(AssistanceRequest)
        .where(
            AssistanceRequest.source == "public",
            AssistanceRequest.claim_state == "available",
            AssistanceRequest.organization_id.is_(None),
            AssistanceRequest.status == "pending",
        )
        .order_by(AssistanceRequest.created_at)
    )
    return [request_view(db, request) for request in requests]


@router.post("/central-requests/{request_id}/claim", response_model=RequestView)
def claim_central_request(
    request_id: UUID,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> RequestView:
    organization = require_active_organization(db, coordinator)
    claimed_at = datetime.now(timezone.utc)
    claimed_id = db.scalar(
        update(AssistanceRequest)
        .where(
            AssistanceRequest.id == request_id,
            AssistanceRequest.source == "public",
            AssistanceRequest.claim_state == "available",
            AssistanceRequest.organization_id.is_(None),
            AssistanceRequest.status == "pending",
        )
        .values(
            organization_id=organization.id,
            claim_state="claimed",
            claim_actor_account_id=coordinator.id,
            claimed_at=claimed_at,
        )
        .returning(AssistanceRequest.id)
    )
    if claimed_id is None:
        db.rollback()
        request = db.get(AssistanceRequest, request_id)
        if request is None:
            raise HTTPException(status_code=404, detail="Request not found")

        owner = db.get(Organization, request.organization_id) if request.organization_id else None
        detail = {"message": "Request is no longer available to claim"}
        if owner is not None:
            detail["claimed_by_organization"] = owner.name
        raise HTTPException(status_code=409, detail=detail)

    db.commit()
    request = db.get(AssistanceRequest, request_id)
    return request_view(db, request)
