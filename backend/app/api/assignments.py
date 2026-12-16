"""Volunteer assignment views and status transitions."""

from datetime import datetime, timezone
from typing import Annotated, Iterable
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import current_session, get_db
from app.services.notification_service import add_volunteer_notification
from app.models import (
    AssistanceRequest,
    RequestPrivateDetails,
    RequestRequiredSkill,
    Skill,
    UserAccount,
    UserSession,
    VolunteerAssignment,
    VolunteerExperience,
    VolunteerProfile,
)
from app.services.retention import audit_and_remove_operational_details

router = APIRouter(prefix="/volunteer/assignments", tags=["volunteer assignments"])
ACTIVE_ASSIGNMENT_STATES = ("invited", "accepted", "in_progress")
FILLED_ASSIGNMENT_STATES = ("accepted", "in_progress", "completed")


class VolunteerAssignmentView(BaseModel):
    assignment_id: UUID
    request_id: UUID
    title: str
    description: str
    need_type: str
    urgency: str
    requested_volunteer_count: int
    required_skills: list[str]
    request_status: str
    assignment_status: str
    invitation_round: int
    invitation_rank: int
    location_text: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    callback_phone: str | None = None


class VolunteerAvailabilityInput(BaseModel):
    is_available: bool


class VolunteerAvailabilityView(BaseModel):
    is_available: bool


def current_volunteer(
    authenticated: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> UserAccount:
    account, _ = authenticated
    if account.role != "volunteer":
        raise HTTPException(status_code=403, detail="Volunteer access required")
    return account


@router.get("/availability", response_model=VolunteerAvailabilityView)
def get_my_availability(
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAvailabilityView:
    profile = db.get(VolunteerProfile, volunteer.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Volunteer profile not found")
    return VolunteerAvailabilityView(is_available=profile.is_available)


@router.patch("/availability", response_model=VolunteerAvailabilityView)
def update_my_availability(
    payload: VolunteerAvailabilityInput,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAvailabilityView:
    from app.services.matching_service import auto_advance_matching

    profile = db.get(VolunteerProfile, volunteer.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Volunteer profile not found")
    profile.is_available = payload.is_available

    if not payload.is_available:
        open_invites = list(
            db.scalars(
                select(VolunteerAssignment)
                .where(
                    VolunteerAssignment.volunteer_user_account_id == volunteer.id,
                    VolunteerAssignment.status == "invited",
                )
                .with_for_update()
            )
        )
        affected_request_ids = [invite.request_id for invite in open_invites]
        for invite in open_invites:
            invite.status = "cancelled"
            add_volunteer_notification(
                db,
                volunteer.id,
                invite.request_id,
                "not_selected",
                invite.invitation_round,
            )
        db.flush()
        for request_id in affected_request_ids:
            req = db.scalar(
                select(AssistanceRequest)
                .where(AssistanceRequest.id == request_id)
                .with_for_update()
            )
            if req is not None:
                auto_advance_matching(db, req)

    db.commit()
    return VolunteerAvailabilityView(is_available=profile.is_available)


def create_invitation_batch(
    db: Session,
    request: AssistanceRequest,
    ranked_volunteer_ids: Iterable[UUID],
    batch_size: int,
) -> list[VolunteerAssignment]:
    """Create invitations for a ranked list supplied by the future matching service."""
    if request.status not in ("ready_for_matching", "matched"):
        raise ValueError("Only verified requests can receive volunteer invitations")
    if batch_size < 1:
        raise ValueError("Invitation batch size must be positive")

    ranked_ids = list(dict.fromkeys(ranked_volunteer_ids))
    if not ranked_ids:
        return []
    existing_ids = set(
        db.scalars(
            select(VolunteerAssignment.volunteer_user_account_id).where(
                VolunteerAssignment.request_id == request.id
            )
        )
    )
    active_ids = set(
        db.scalars(
            select(VolunteerAssignment.volunteer_user_account_id).where(
                VolunteerAssignment.status.in_(ACTIVE_ASSIGNMENT_STATES)
            )
        )
    )
    eligible_ids = set(
        db.scalars(
            select(UserAccount.id)
            .join(VolunteerProfile, VolunteerProfile.user_account_id == UserAccount.id)
            .where(
                UserAccount.id.in_(ranked_ids),
                UserAccount.organization_id == request.organization_id,
                UserAccount.role == "volunteer",
                UserAccount.is_active.is_(True),
                VolunteerProfile.is_available.is_(True),
            )
        )
    )
    selected_ids = [
        volunteer_id
        for volunteer_id in ranked_ids
        if volunteer_id in eligible_ids
        and volunteer_id not in existing_ids
        and volunteer_id not in active_ids
    ][:batch_size]
    if not selected_ids:
        return []

    request.invitation_round += 1
    request.invitation_batch_size = batch_size
    request.status = "matched"
    assignments = [
        VolunteerAssignment(
            request_id=request.id,
            volunteer_user_account_id=volunteer_id,
            invitation_round=request.invitation_round,
            invitation_rank=rank,
        )
        for rank, volunteer_id in enumerate(selected_ids, start=1)
    ]
    db.add_all(assignments)
    for assignment in assignments:
        add_volunteer_notification(
            db,
            assignment.volunteer_user_account_id,
            request.id,
            "invitation",
            request.invitation_round,
        )
    return assignments


def _assignment_for_volunteer(
    db: Session, volunteer: UserAccount, assignment_id: UUID, *, lock: bool = False
) -> VolunteerAssignment:
    statement = select(VolunteerAssignment).where(
        VolunteerAssignment.id == assignment_id,
        VolunteerAssignment.volunteer_user_account_id == volunteer.id,
    )
    if lock:
        statement = statement.with_for_update()
    assignment = db.scalar(statement)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return assignment


def _request_for_assignment(
    db: Session, volunteer: UserAccount, assignment: VolunteerAssignment, *, lock: bool = False
) -> AssistanceRequest:
    statement = select(AssistanceRequest).where(
        AssistanceRequest.id == assignment.request_id,
        AssistanceRequest.organization_id == volunteer.organization_id,
    )
    if lock:
        statement = statement.with_for_update()
    request = db.scalar(statement)
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    return request


def _assignment_view(
    db: Session,
    request: AssistanceRequest,
    assignment: VolunteerAssignment,
) -> VolunteerAssignmentView:
    skill_names = list(
        db.scalars(
            select(Skill.name)
            .join(RequestRequiredSkill, RequestRequiredSkill.skill_id == Skill.id)
            .where(RequestRequiredSkill.request_id == request.id)
            .order_by(Skill.name)
        )
    )
    can_view_location = assignment.status in ("accepted", "in_progress")
    details = db.get(RequestPrivateDetails, request.id) if can_view_location else None
    return VolunteerAssignmentView(
        assignment_id=assignment.id,
        request_id=request.id,
        title=request.title,
        description=request.description,
        need_type=request.need_type or "",
        urgency=request.urgency or "",
        requested_volunteer_count=request.requested_volunteer_count,
        required_skills=skill_names,
        request_status=request.status,
        assignment_status=assignment.status,
        invitation_round=assignment.invitation_round,
        invitation_rank=assignment.invitation_rank,
        location_text=details.location_text if details else None,
        latitude=details.latitude if details else None,
        longitude=details.longitude if details else None,
        callback_phone=details.callback_phone if details else None,
    )


def _refresh_request_status(db: Session, request: AssistanceRequest) -> None:
    assignments = list(
        db.scalars(
            select(VolunteerAssignment)
            .where(VolunteerAssignment.request_id == request.id)
            .with_for_update()
        )
    )
    filled = [assignment for assignment in assignments if assignment.status in FILLED_ASSIGNMENT_STATES]
    completed_count = sum(assignment.status == "completed" for assignment in filled)
    active_count = len(filled)

    if completed_count >= request.requested_volunteer_count:
        request.status = "completed"
    elif active_count >= request.requested_volunteer_count:
        request.status = (
            "in_progress"
            if any(assignment.status == "in_progress" for assignment in filled)
            else "accepted"
        )
    elif request.status not in ("cancelled", "rejected", "completed"):
        request.status = "matched"

    if request.status in ("accepted", "in_progress", "completed", "cancelled", "rejected"):
        for assignment in assignments:
            if assignment.status == "invited":
                assignment.status = "cancelled"
                add_volunteer_notification(
                    db,
                    assignment.volunteer_user_account_id,
                    request.id,
                    "not_selected",
                    assignment.invitation_round,
                )


def _transition_assignment(
    assignment_id: UUID,
    volunteer: UserAccount,
    db: Session,
    expected_status: str,
    next_status: str,
) -> VolunteerAssignmentView:
    assignment = _assignment_for_volunteer(db, volunteer, assignment_id)
    request = _request_for_assignment(db, volunteer, assignment, lock=True)
    assignment = _assignment_for_volunteer(db, volunteer, assignment_id, lock=True)
    if assignment.status != expected_status:
        raise HTTPException(
            status_code=409,
            detail=f"Assignment must be {expected_status} to move to {next_status}",
        )

    now = datetime.now(timezone.utc)
    if next_status == "accepted":
        if request.status != "matched":
            raise HTTPException(status_code=409, detail="This request is no longer accepting volunteers")
        assignment.accepted_at = now
        add_volunteer_notification(
            db,
            volunteer.id,
            request.id,
            "assignment_awarded",
            assignment.invitation_round,
        )
    elif next_status == "in_progress":
        if request.status not in ("accepted", "in_progress"):
            raise HTTPException(status_code=409, detail="The request is not ready to start")
        assignment.started_at = now
    elif next_status == "completed":
        if request.status != "in_progress":
            raise HTTPException(status_code=409, detail="The request is not in progress")
        assignment.completed_at = now
        if request.need_type is not None:
            experience = db.get(VolunteerExperience, (volunteer.id, request.need_type))
            if experience is None:
                db.add(
                    VolunteerExperience(
                        user_account_id=volunteer.id,
                        need_type=request.need_type,
                        completed_task_count=1,
                    )
                )
            else:
                experience.completed_task_count += 1
    assignment.status = next_status
    _refresh_request_status(db, request)
    result = _assignment_view(db, request, assignment)
    if request.status == "completed":
        request.closed_at = now
        audit_and_remove_operational_details(db, request.id, "completed", now)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Assignment changed concurrently; retry") from error
    if request.status != "completed":
        db.refresh(assignment)
        db.refresh(request)
    return result


@router.get("", response_model=list[VolunteerAssignmentView])
def list_my_assignments(
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> list[VolunteerAssignmentView]:
    assignments = list(
        db.scalars(
            select(VolunteerAssignment)
            .where(VolunteerAssignment.volunteer_user_account_id == volunteer.id)
            .order_by(VolunteerAssignment.created_at.desc())
        )
    )
    requests = {
        request.id: request
        for request in db.scalars(
            select(AssistanceRequest).where(
                AssistanceRequest.id.in_([assignment.request_id for assignment in assignments]),
                AssistanceRequest.organization_id == volunteer.organization_id,
            )
        )
    } if assignments else {}
    return [
        _assignment_view(db, requests[assignment.request_id], assignment)
        for assignment in assignments
        if assignment.request_id in requests
    ]


@router.post("/{assignment_id}/accept", response_model=VolunteerAssignmentView)
def accept_assignment(
    assignment_id: UUID,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAssignmentView:
    return _transition_assignment(assignment_id, volunteer, db, "invited", "accepted")


@router.post("/{assignment_id}/decline", response_model=VolunteerAssignmentView)
def decline_assignment(
    assignment_id: UUID,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAssignmentView:
    from app.services.matching_service import auto_advance_matching

    assignment = _assignment_for_volunteer(db, volunteer, assignment_id)
    request = _request_for_assignment(db, volunteer, assignment, lock=True)
    assignment = _assignment_for_volunteer(db, volunteer, assignment_id, lock=True)
    if assignment.status != "invited":
        raise HTTPException(
            status_code=409,
            detail="Only open invitations can be declined",
        )
    if request.status in ("completed", "rejected", "cancelled"):
        raise HTTPException(status_code=409, detail="This request is already closed")

    assignment.status = "declined"
    db.flush()
    _refresh_request_status(db, request)
    auto_advance_matching(db, request)
    result = _assignment_view(db, request, assignment)
    db.commit()
    db.refresh(assignment)
    return result


@router.post("/{assignment_id}/start", response_model=VolunteerAssignmentView)
def start_assignment(
    assignment_id: UUID,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAssignmentView:
    return _transition_assignment(assignment_id, volunteer, db, "accepted", "in_progress")


@router.post("/{assignment_id}/complete", response_model=VolunteerAssignmentView)
def complete_assignment(
    assignment_id: UUID,
    volunteer: Annotated[UserAccount, Depends(current_volunteer)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerAssignmentView:
    return _transition_assignment(assignment_id, volunteer, db, "in_progress", "completed")
