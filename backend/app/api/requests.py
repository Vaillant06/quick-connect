"""Public and coordinator request intake with read-only tracking lookup."""

from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_db
from app.api.coordinator import checked_skills, current_coordinator
from app.models import (
    AssistanceRequest,
    Organization,
    OrganizationPhoneNumber,
    RequestPrivateDetails,
    RequestRequiredSkill,
    RequestSuggestedSkill,
    Skill,
    UserAccount,
    VolunteerAssignment,
    VolunteerProfile,
)
from app.services.notification_service import add_public_request_notifications, add_volunteer_notification
from app.services.retention import audit_and_remove_operational_details

public_router = APIRouter(prefix="/public", tags=["public requests"])
coordinator_router = APIRouter(prefix="/coordinator", tags=["coordinator requests"])

NeedType = Literal["healthcare", "education", "food", "disaster_relief"]


class RequestInput(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    description: str = Field(min_length=1, max_length=10000)
    requested_volunteer_count: int = Field(ge=1, le=1000)
    need_type: NeedType | None = None
    suggested_skill_ids: list[UUID] = Field(default_factory=list)
    location_text: str | None = Field(default=None, min_length=1, max_length=2000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    callback_phone: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def check_location(self):
        if not self.title.strip() or not self.description.strip():
            raise ValueError("Title and description cannot be blank")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together")
        if not (self.location_text and self.location_text.strip()) and self.latitude is None:
            raise ValueError("Provide an address/locality or device coordinates")
        return self


class RequestView(BaseModel):
    id: UUID
    title: str
    description: str
    requested_volunteer_count: int
    need_type: str | None
    suggested_skill_ids: list[UUID]
    suggested_skill_names: list[str]
    urgency: str | None
    status: str
    location_text: str | None
    latitude: float | None
    longitude: float | None
    callback_phone: str | None
    created_at: datetime


class SkillView(BaseModel):
    id: UUID
    name: str


class PublicOrganizationView(BaseModel):
    id: UUID
    name: str
    phone_numbers: list[str]


class VerifyRequestInput(BaseModel):
    need_type: NeedType
    urgency: Literal["low", "medium", "high"]
    required_skill_ids: list[UUID] = Field(min_length=1)


class RejectRequestInput(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class CancelRequestInput(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class UpdateRequestLocationInput(BaseModel):
    location_text: str | None = Field(default=None, max_length=2000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def check_location(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together")
        return self


class CoordinatorRequestView(RequestView):
    claim_state: str
    required_skill_ids: list[UUID]
    required_skill_names: list[str]
    verified_by_account_id: UUID | None
    verified_at: datetime | None
    rejection_reason: str | None
    cancellation_reason: str | None
    cancelled_by_account_id: UUID | None
    cancelled_at: datetime | None
    assigned_volunteer_names: list[str]


def request_view(db: Session, request: AssistanceRequest) -> RequestView:
    closed = request.status in ("completed", "rejected", "cancelled")
    private_details = None if closed else db.get(RequestPrivateDetails, request.id)
    skills = list(
        db.scalars(
            select(Skill)
            .join(RequestSuggestedSkill, RequestSuggestedSkill.skill_id == Skill.id)
            .where(RequestSuggestedSkill.request_id == request.id)
            .order_by(Skill.name)
        )
    )
    return RequestView(
        id=request.id,
        title=request.title,
        description=request.description,
        requested_volunteer_count=request.requested_volunteer_count,
        need_type=request.need_type,
        suggested_skill_ids=[skill.id for skill in skills],
        suggested_skill_names=[skill.name for skill in skills],
        urgency=request.urgency,
        status=request.status,
        location_text=private_details.location_text if private_details else None,
        latitude=private_details.latitude if private_details else None,
        longitude=private_details.longitude if private_details else None,
        callback_phone=private_details.callback_phone if private_details else None,
        created_at=request.created_at,
    )


def coordinator_request_view(
    db: Session, request: AssistanceRequest
) -> CoordinatorRequestView:
    base = request_view(db, request)
    skills = list(
        db.scalars(
            select(Skill)
            .join(RequestRequiredSkill, RequestRequiredSkill.skill_id == Skill.id)
            .where(RequestRequiredSkill.request_id == request.id)
            .order_by(Skill.name)
        )
    )
    assigned_volunteer_names = list(
        db.scalars(
            select(VolunteerProfile.name)
            .join(
                VolunteerAssignment,
                VolunteerAssignment.volunteer_user_account_id
                == VolunteerProfile.user_account_id,
            )
            .where(
                VolunteerAssignment.request_id == request.id,
                VolunteerAssignment.status.in_(("accepted", "in_progress", "completed")),
            )
            .order_by(VolunteerProfile.name)
        )
    )
    return CoordinatorRequestView(
        **base.model_dump(),
        claim_state=request.claim_state,
        required_skill_ids=[skill.id for skill in skills],
        required_skill_names=[skill.name for skill in skills],
        verified_by_account_id=request.verified_by_account_id,
        verified_at=request.verified_at,
        rejection_reason=request.rejection_reason,
        cancellation_reason=request.cancellation_reason,
        cancelled_by_account_id=request.cancelled_by_account_id,
        cancelled_at=request.cancelled_at,
        assigned_volunteer_names=assigned_volunteer_names,
    )


def owned_pending_request(
    db: Session, coordinator: UserAccount, request_id: UUID
) -> AssistanceRequest:
    request = db.scalar(
        select(AssistanceRequest)
        .where(
            AssistanceRequest.id == request_id,
            AssistanceRequest.organization_id == coordinator.organization_id,
        )
        .with_for_update()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found in your organization")
    if request.status != "pending":
        raise HTTPException(status_code=409, detail="Only pending requests can be reviewed")
    return request


def save_request(
    db: Session,
    payload: RequestInput,
    *,
    source: Literal["public", "phone"],
    organization_id: UUID | None = None,
    created_by_account_id: UUID | None = None,
) -> RequestView:
    skills = checked_skills(db, payload.suggested_skill_ids)
    location_text = payload.location_text.strip() if payload.location_text else None
    callback_phone = payload.callback_phone.strip() if payload.callback_phone else None
    if callback_phone == "":
        callback_phone = None

    request = AssistanceRequest(
        organization_id=organization_id,
        submitted_by_account_id=created_by_account_id,
        source=source,
        claim_state="available" if source == "public" else "claimed",
        title=payload.title.strip(),
        description=payload.description.strip(),
        requested_volunteer_count=payload.requested_volunteer_count,
        need_type=payload.need_type,
        status="pending",
    )
    db.add(request)
    db.flush()
    db.add(
        RequestPrivateDetails(
            request_id=request.id,
            location_text=location_text,
            latitude=payload.latitude,
            longitude=payload.longitude,
            callback_phone=callback_phone,
        )
    )
    db.add_all(
        [RequestSuggestedSkill(request_id=request.id, skill_id=skill.id) for skill in skills]
    )
    if source == "public":
        add_public_request_notifications(db, request.id)
    db.commit()
    db.refresh(request)
    return request_view(db, request)


@public_router.get("/skills", response_model=list[SkillView])
def public_skill_catalogue(db: Annotated[Session, Depends(get_db)]) -> list[Skill]:
    return list(db.scalars(select(Skill).where(Skill.is_active.is_(True)).order_by(Skill.name)))


@public_router.get("/organizations", response_model=list[PublicOrganizationView])
def public_organizations(
    db: Annotated[Session, Depends(get_db)],
) -> list[PublicOrganizationView]:
    organizations = list(
        db.scalars(
            select(Organization)
            .where(Organization.is_active.is_(True))
            .order_by(Organization.name)
        )
    )
    if not organizations:
        return []
    phone_rows = db.execute(
        select(OrganizationPhoneNumber.organization_id, OrganizationPhoneNumber.phone_number)
        .where(OrganizationPhoneNumber.organization_id.in_([org.id for org in organizations]))
        .order_by(OrganizationPhoneNumber.phone_number)
    )
    numbers_by_org: dict[UUID, list[str]] = {org.id: [] for org in organizations}
    for org_id, phone_number in phone_rows:
        numbers_by_org[org_id].append(phone_number)
    return [
        PublicOrganizationView(
            id=org.id,
            name=org.name,
            phone_numbers=numbers_by_org[org.id],
        )
        for org in organizations
    ]


@public_router.post("/requests", response_model=RequestView, status_code=status.HTTP_201_CREATED)
def submit_public_request(
    payload: RequestInput,
    db: Annotated[Session, Depends(get_db)],
) -> RequestView:
    return save_request(db, payload, source="public")


@public_router.get("/requests/{request_id}", response_model=RequestView)
def lookup_request(
    request_id: UUID,
    db: Annotated[Session, Depends(get_db)],
) -> RequestView:
    request = db.get(AssistanceRequest, request_id)
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    return request_view(db, request)


@coordinator_router.post("/requests", response_model=RequestView, status_code=status.HTTP_201_CREATED)
def create_phone_request(
    payload: RequestInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> RequestView:
    return save_request(
        db,
        payload,
        source="phone",
        organization_id=coordinator.organization_id,
        created_by_account_id=coordinator.id,
    )


@coordinator_router.get("/requests", response_model=list[CoordinatorRequestView])
def list_organization_requests(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[CoordinatorRequestView]:
    requests = db.scalars(
        select(AssistanceRequest)
        .where(AssistanceRequest.organization_id == coordinator.organization_id)
        .order_by(AssistanceRequest.created_at.desc())
    )
    return [coordinator_request_view(db, request) for request in requests]


@coordinator_router.post(
    "/requests/{request_id}/verify", response_model=CoordinatorRequestView
)
def verify_request(
    request_id: UUID,
    payload: VerifyRequestInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> CoordinatorRequestView:
    request = owned_pending_request(db, coordinator, request_id)
    skills = checked_skills(db, payload.required_skill_ids)
    request.need_type = payload.need_type
    request.urgency = payload.urgency
    request.status = "ready_for_matching"
    request.verified_by_account_id = coordinator.id
    request.verified_at = datetime.now(timezone.utc)
    db.add_all(
        [RequestRequiredSkill(request_id=request.id, skill_id=skill.id) for skill in skills]
    )
    db.commit()
    db.refresh(request)
    return coordinator_request_view(db, request)


@coordinator_router.patch(
    "/requests/{request_id}/location", response_model=CoordinatorRequestView
)
def update_request_location(
    request_id: UUID,
    payload: UpdateRequestLocationInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> CoordinatorRequestView:
    """Allow the owning organization's coordinator to confirm or adjust the request pin."""
    request = db.scalar(
        select(AssistanceRequest)
        .where(
            AssistanceRequest.id == request_id,
            AssistanceRequest.organization_id == coordinator.organization_id,
        )
        .with_for_update()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found in your organization")
    if request.status in ("completed", "rejected", "cancelled"):
        raise HTTPException(status_code=409, detail="Closed requests cannot be updated")

    private_details = db.get(RequestPrivateDetails, request.id)
    if private_details is None:
        raise HTTPException(status_code=404, detail="Request location details unavailable")

    changes = payload.model_dump(exclude_unset=True)
    if ("latitude" in changes) != ("longitude" in changes):
        raise HTTPException(
            status_code=422, detail="Latitude and longitude must be updated together"
        )

    next_text = (
        changes["location_text"].strip() or None
        if "location_text" in changes and changes["location_text"] is not None
        else (None if "location_text" in changes else private_details.location_text)
    )
    next_lat = changes["latitude"] if "latitude" in changes else private_details.latitude
    next_lon = changes["longitude"] if "longitude" in changes else private_details.longitude
    if not next_text and next_lat is None:
        raise HTTPException(
            status_code=422, detail="Provide an address/locality or map coordinates"
        )

    private_details.location_text = next_text
    private_details.latitude = next_lat
    private_details.longitude = next_lon
    db.commit()
    db.refresh(request)
    return coordinator_request_view(db, request)


@coordinator_router.post(
    "/requests/{request_id}/reject", response_model=CoordinatorRequestView
)
def reject_request(
    request_id: UUID,
    payload: RejectRequestInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> CoordinatorRequestView:
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=422, detail="Provide a rejection reason")
    request = owned_pending_request(db, coordinator, request_id)
    request.status = "rejected"
    request.rejection_reason = reason
    now = datetime.now(timezone.utc)
    request.closed_at = now
    result = coordinator_request_view(db, request)
    audit_and_remove_operational_details(db, request.id, "rejected", now)
    db.commit()
    return result


@coordinator_router.post(
    "/requests/{request_id}/cancel", response_model=CoordinatorRequestView
)
def cancel_request(
    request_id: UUID,
    payload: CancelRequestInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> CoordinatorRequestView:
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=422, detail="Provide a cancellation reason")
    request = db.scalar(
        select(AssistanceRequest)
        .where(
            AssistanceRequest.id == request_id,
            AssistanceRequest.organization_id == coordinator.organization_id,
        )
        .with_for_update()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found in your organization")
    if request.status in ("completed", "rejected", "cancelled"):
        raise HTTPException(status_code=409, detail="This request is already closed")

    request.status = "cancelled"
    request.cancellation_reason = reason
    request.cancelled_by_account_id = coordinator.id
    now = datetime.now(timezone.utc)
    request.cancelled_at = now
    request.closed_at = now
    result = coordinator_request_view(db, request)
    active_assignments = list(
        db.scalars(
            select(VolunteerAssignment)
            .where(
                VolunteerAssignment.request_id == request.id,
                VolunteerAssignment.status.in_(("invited", "accepted", "in_progress")),
            )
            .with_for_update()
        )
    )
    for assignment in active_assignments:
        add_volunteer_notification(
            db,
            assignment.volunteer_user_account_id,
            request.id,
            "request_cancelled",
            assignment.invitation_round,
        )
    audit_and_remove_operational_details(db, request.id, "cancelled", now)
    db.commit()
    return result
