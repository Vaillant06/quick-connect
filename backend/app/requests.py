"""Public and coordinator request intake with read-only tracking lookup."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_db
from app.coordinator import checked_skills, current_coordinator
from app.models import (
    AssistanceRequest,
    RequestPrivateDetails,
    RequestSuggestedSkill,
    Skill,
    UserAccount,
)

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


def request_view(db: Session, request: AssistanceRequest) -> RequestView:
    private_details = db.get(RequestPrivateDetails, request.id)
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
    db.commit()
    db.refresh(request)
    return request_view(db, request)


@public_router.get("/skills", response_model=list[SkillView])
def public_skill_catalogue(db: Annotated[Session, Depends(get_db)]) -> list[Skill]:
    return list(db.scalars(select(Skill).where(Skill.is_active.is_(True)).order_by(Skill.name)))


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


@coordinator_router.get("/requests", response_model=list[RequestView])
def list_organization_requests(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[RequestView]:
    requests = db.scalars(
        select(AssistanceRequest)
        .where(AssistanceRequest.organization_id == coordinator.organization_id)
        .order_by(AssistanceRequest.created_at.desc())
    )
    return [request_view(db, request) for request in requests]
