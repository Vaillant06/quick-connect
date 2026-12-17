"""Coordinator matching queue, candidate score previews, invitation batches, exclusions, and slot reopening."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import case, select
from sqlalchemy.orm import Session

from app.api.assignments import (
    _refresh_request_status,
    create_invitation_batch,
)
from app.api.auth import get_db
from app.api.coordinator import current_coordinator
from app.models import (
    AssistanceRequest,
    RequestVolunteerExclusion,
    UserAccount,
    VolunteerAssignment,
    VolunteerProfile,
)
from app.services.matching_service import (
    DEFAULT_INVITATION_BATCH_SIZE,
    auto_advance_matching,
    compute_match_preview,
)
from app.services.notification_service import add_volunteer_notification

router = APIRouter(prefix="/coordinator", tags=["coordinator matching"])


class RankedCandidateView(BaseModel):
    rank: int
    volunteer_id: UUID
    name: str
    email: str
    phone: str
    address: str
    has_coordinates: bool
    matched_skills: list[str]
    missing_skills: list[str]
    completed_task_count: int
    distance_km: float | None
    skill_score: float
    distance_score: float
    experience_score: float
    total_score: float


class RequestAssignmentSummaryView(BaseModel):
    assignment_id: UUID
    volunteer_id: UUID
    volunteer_name: str
    volunteer_email: str
    status: str
    invitation_round: int
    invitation_rank: int
    created_at: datetime
    accepted_at: datetime | None
    started_at: datetime | None
    completed_at: datetime | None


class RequestExclusionView(BaseModel):
    id: UUID
    volunteer_id: UUID
    volunteer_name: str
    reason: str
    created_at: datetime


class MatchPreviewView(BaseModel):
    request_id: UUID
    title: str
    status: str
    need_type: str | None
    urgency: str | None
    requested_volunteer_count: int
    filled_slots: int
    remaining_slots: int
    open_invitations: int
    default_batch_size: int
    invitation_round: int
    osrm_available: bool
    request_has_coordinates: bool
    required_skill_names: list[str]
    candidates: list[RankedCandidateView]
    assignments: list[RequestAssignmentSummaryView]
    exclusions: list[RequestExclusionView]


class MatchRunInput(BaseModel):
    batch_size: int = Field(default=DEFAULT_INVITATION_BATCH_SIZE, ge=1, le=50)


class MatchRunResponse(BaseModel):
    invited_count: int
    message: str
    preview: MatchPreviewView


class ExclusionInput(BaseModel):
    volunteer_id: UUID
    reason: str = Field(min_length=3, max_length=1000)


class CancelAssignmentInput(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class MatchingQueueItemView(BaseModel):
    priority_rank: int
    request_id: UUID
    title: str
    urgency: str | None
    need_type: str | None
    status: str
    requested_volunteer_count: int
    verified_at: datetime | None


def _owned_request(
    db: Session,
    coordinator: UserAccount,
    request_id: UUID,
    *,
    lock: bool = False,
) -> AssistanceRequest:
    statement = select(AssistanceRequest).where(
        AssistanceRequest.id == request_id,
        AssistanceRequest.organization_id == coordinator.organization_id,
    )
    if lock:
        statement = statement.with_for_update()
    request = db.scalar(statement)
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found in your organization")
    return request


def _build_match_preview_view(
    db: Session, request: AssistanceRequest
) -> MatchPreviewView:
    preview = compute_match_preview(db, request)

    assignment_rows = list(
        db.execute(
            select(VolunteerAssignment, VolunteerProfile, UserAccount)
            .join(
                UserAccount,
                UserAccount.id == VolunteerAssignment.volunteer_user_account_id,
            )
            .join(
                VolunteerProfile,
                VolunteerProfile.user_account_id == VolunteerAssignment.volunteer_user_account_id,
            )
            .where(VolunteerAssignment.request_id == request.id)
            .order_by(
                VolunteerAssignment.invitation_round.desc(),
                VolunteerAssignment.invitation_rank.asc(),
            )
        )
    )
    exclusion_rows = list(
        db.execute(
            select(RequestVolunteerExclusion, VolunteerProfile)
            .join(
                VolunteerProfile,
                VolunteerProfile.user_account_id == RequestVolunteerExclusion.volunteer_user_account_id,
            )
            .where(RequestVolunteerExclusion.request_id == request.id)
            .order_by(RequestVolunteerExclusion.created_at.desc())
        )
    )

    return MatchPreviewView(
        request_id=request.id,
        title=request.title,
        status=request.status,
        need_type=request.need_type,
        urgency=request.urgency,
        requested_volunteer_count=request.requested_volunteer_count,
        filled_slots=preview.filled_slots,
        remaining_slots=preview.remaining_slots,
        open_invitations=preview.open_invitations,
        default_batch_size=request.invitation_batch_size or DEFAULT_INVITATION_BATCH_SIZE,
        invitation_round=request.invitation_round,
        osrm_available=preview.osrm_available,
        request_has_coordinates=preview.request_has_coordinates,
        required_skill_names=preview.required_skill_names,
        candidates=[
            RankedCandidateView(**candidate.__dict__) for candidate in preview.candidates
        ],
        assignments=[
            RequestAssignmentSummaryView(
                assignment_id=assignment.id,
                volunteer_id=account.id,
                volunteer_name=profile.name,
                volunteer_email=account.email,
                status=assignment.status,
                invitation_round=assignment.invitation_round,
                invitation_rank=assignment.invitation_rank,
                created_at=assignment.created_at,
                accepted_at=assignment.accepted_at,
                started_at=assignment.started_at,
                completed_at=assignment.completed_at,
            )
            for assignment, profile, account in assignment_rows
        ],
        exclusions=[
            RequestExclusionView(
                id=exclusion.id,
                volunteer_id=exclusion.volunteer_user_account_id,
                volunteer_name=profile.name,
                reason=exclusion.reason,
                created_at=exclusion.created_at,
            )
            for exclusion, profile in exclusion_rows
        ],
    )


@router.get("/matching/queue", response_model=list[MatchingQueueItemView])
def get_matching_queue(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[MatchingQueueItemView]:
    """List verified requests prioritized by urgency (High, Medium, Low) and FIFO verified_at."""
    urgency_order = case(
        (AssistanceRequest.urgency == "high", 0),
        (AssistanceRequest.urgency == "medium", 1),
        (AssistanceRequest.urgency == "low", 2),
        else_=3,
    )
    requests = list(
        db.scalars(
            select(AssistanceRequest)
            .where(
                AssistanceRequest.organization_id == coordinator.organization_id,
                AssistanceRequest.status.in_(("ready_for_matching", "matched")),
            )
            .order_by(
                urgency_order.asc(),
                AssistanceRequest.verified_at.asc(),
                AssistanceRequest.created_at.asc(),
            )
        )
    )
    return [
        MatchingQueueItemView(
            priority_rank=index,
            request_id=req.id,
            title=req.title,
            urgency=req.urgency,
            need_type=req.need_type,
            status=req.status,
            requested_volunteer_count=req.requested_volunteer_count,
            verified_at=req.verified_at,
        )
        for index, req in enumerate(requests, start=1)
    ]


@router.get("/requests/{request_id}/match-preview", response_model=MatchPreviewView)
def preview_request_matches(
    request_id: UUID,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> MatchPreviewView:
    """Return ranked eligible volunteer candidates, score explanations, and current assignments."""
    request = _owned_request(db, coordinator, request_id)
    if request.status == "pending":
        raise HTTPException(
            status_code=409,
            detail="Verify this request before viewing volunteer match recommendations",
        )
    return _build_match_preview_view(db, request)


@router.post("/requests/{request_id}/match", response_model=MatchRunResponse)
def run_request_matching(
    request_id: UUID,
    payload: MatchRunInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> MatchRunResponse:
    """Score eligible organization volunteers and send invitations to the top K candidates."""
    request = _owned_request(db, coordinator, request_id, lock=True)
    if request.status not in ("ready_for_matching", "matched"):
        raise HTTPException(
            status_code=409,
            detail="Only verified or open matched requests can invite volunteers",
        )

    preview = compute_match_preview(db, request)
    if preview.remaining_slots == 0:
        raise HTTPException(
            status_code=409,
            detail="All requested volunteer slots are already filled",
        )

    created = create_invitation_batch(
        db,
        request,
        [candidate.volunteer_id for candidate in preview.candidates],
        payload.batch_size,
    )
    db.commit()
    db.refresh(request)

    updated_preview = _build_match_preview_view(db, request)
    if not created:
        message = "No eligible available volunteers could be invited right now."
    elif len(created) < updated_preview.remaining_slots:
        message = (
            f"Invited {len(created)} available "
            f"{'volunteer' if len(created) == 1 else 'volunteers'}. "
            f"{updated_preview.remaining_slots} slots remain unfilled."
        )
    else:
        message = f"Sent invitations to {len(created)} ranked {'volunteer' if len(created) == 1 else 'volunteers'}."

    return MatchRunResponse(
        invited_count=len(created),
        message=message,
        preview=updated_preview,
    )


@router.post("/requests/{request_id}/exclusions", response_model=MatchPreviewView)
def exclude_volunteer_from_request(
    request_id: UUID,
    payload: ExclusionInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> MatchPreviewView:
    """Exclude a volunteer from matching on this request with a recorded reason."""
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=422, detail="Provide an exclusion reason")

    request = _owned_request(db, coordinator, request_id, lock=True)
    if request.status in ("completed", "rejected", "cancelled"):
        raise HTTPException(status_code=409, detail="Closed requests cannot be updated")

    volunteer = db.scalar(
        select(UserAccount).where(
            UserAccount.id == payload.volunteer_id,
            UserAccount.organization_id == coordinator.organization_id,
            UserAccount.role == "volunteer",
        )
    )
    if volunteer is None:
        raise HTTPException(status_code=404, detail="Volunteer not found in your organization")

    existing = db.scalar(
        select(RequestVolunteerExclusion).where(
            RequestVolunteerExclusion.request_id == request.id,
            RequestVolunteerExclusion.volunteer_user_account_id == volunteer.id,
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Volunteer is already excluded for this request")

    db.add(
        RequestVolunteerExclusion(
            request_id=request.id,
            volunteer_user_account_id=volunteer.id,
            excluded_by_account_id=coordinator.id,
            reason=reason,
        )
    )

    open_invite = db.scalar(
        select(VolunteerAssignment)
        .where(
            VolunteerAssignment.request_id == request.id,
            VolunteerAssignment.volunteer_user_account_id == volunteer.id,
            VolunteerAssignment.status == "invited",
        )
        .with_for_update()
    )
    if open_invite is not None:
        open_invite.status = "cancelled"
        add_volunteer_notification(
            db,
            volunteer.id,
            request.id,
            "not_selected",
            open_invite.invitation_round,
        )
        db.flush()
        auto_advance_matching(db, request)

    db.commit()
    db.refresh(request)
    return _build_match_preview_view(db, request)


@router.post(
    "/requests/{request_id}/assignments/{assignment_id}/cancel",
    response_model=MatchPreviewView,
)
def cancel_request_assignment(
    request_id: UUID,
    assignment_id: UUID,
    payload: CancelAssignmentInput,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> MatchPreviewView:
    """Cancel an invitation or assignment slot and auto-advance matching for the reopened slot."""
    reason = payload.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=422, detail="Provide a cancellation reason")

    request = _owned_request(db, coordinator, request_id, lock=True)
    if request.status in ("completed", "rejected", "cancelled"):
        raise HTTPException(status_code=409, detail="Closed requests cannot be updated")

    assignment = db.scalar(
        select(VolunteerAssignment)
        .where(
            VolunteerAssignment.id == assignment_id,
            VolunteerAssignment.request_id == request.id,
        )
        .with_for_update()
    )
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found for this request")
    if assignment.status not in ("invited", "accepted", "in_progress"):
        raise HTTPException(status_code=409, detail="Only open assignments can be cancelled")

    assignment.status = "cancelled"
    add_volunteer_notification(
        db,
        assignment.volunteer_user_account_id,
        request.id,
        "request_cancelled",
        assignment.invitation_round,
    )

    existing_exclusion = db.scalar(
        select(RequestVolunteerExclusion).where(
            RequestVolunteerExclusion.request_id == request.id,
            RequestVolunteerExclusion.volunteer_user_account_id
            == assignment.volunteer_user_account_id,
        )
    )
    if existing_exclusion is None:
        db.add(
            RequestVolunteerExclusion(
                request_id=request.id,
                volunteer_user_account_id=assignment.volunteer_user_account_id,
                excluded_by_account_id=coordinator.id,
                reason=reason,
            )
        )

    db.flush()
    _refresh_request_status(db, request)
    auto_advance_matching(db, request)
    db.commit()
    db.refresh(request)
    return _build_match_preview_view(db, request)
