"""Volunteer scoring, ranking, and automatic invitation-round advancement."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.assignments import ACTIVE_ASSIGNMENT_STATES, FILLED_ASSIGNMENT_STATES, create_invitation_batch
from app.models import (
    AssistanceRequest,
    RequestPrivateDetails,
    RequestRequiredSkill,
    RequestVolunteerExclusion,
    Skill,
    UserAccount,
    VolunteerAssignment,
    VolunteerExperience,
    VolunteerProfile,
    VolunteerSkill,
)
from app.services.map_service import route_distance_matrix_km

OSRM_BATCH_ORIGINS = 24
DEFAULT_INVITATION_BATCH_SIZE = 5
URGENCY_PRIORITY = {"high": 0, "medium": 1, "low": 2}


@dataclass(frozen=True)
class RankedCandidate:
    """Eligible volunteer candidate with 40/40/20 score breakdown."""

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


@dataclass(frozen=True)
class MatchPreviewResult:
    """Ranked candidate list plus request slot and routing availability context."""

    candidates: list[RankedCandidate]
    filled_slots: int
    remaining_slots: int
    open_invitations: int
    osrm_available: bool
    request_has_coordinates: bool
    required_skill_names: list[str]


def score_distance_km(distance_km: float | None) -> float:
    """Score road-route distance using the confirmed FR-033 distance bands."""
    if distance_km is None:
        return 0.0
    if distance_km <= 2.0:
        return 100.0
    if distance_km <= 5.0:
        return 85.0
    if distance_km <= 10.0:
        return 65.0
    if distance_km <= 20.0:
        return 40.0
    if distance_km <= 30.0:
        return 20.0
    return 10.0


def score_experience(completed_task_count: int) -> float:
    """Score completed tasks of the same need type (0-1 = 0, 2 = 20, ..., 6+ = 100)."""
    return float(min(max(completed_task_count - 1, 0), 5) * 20)


def _batched_road_distances_km(
    origins: list[tuple[float, float]],
    destination: tuple[float, float],
) -> tuple[list[float | None], bool]:
    """Query OSRM Table API in chunks of 24 origins to stay within matrix limits."""
    if not origins:
        return [], True

    distances: list[float | None] = []
    all_ok = True
    for start in range(0, len(origins), OSRM_BATCH_ORIGINS):
        chunk = origins[start : start + OSRM_BATCH_ORIGINS]
        chunk_distances, ok = route_distance_matrix_km(chunk, destination)
        distances.extend(chunk_distances)
        if not ok:
            all_ok = False
    return distances, all_ok


def compute_match_preview(db: Session, request: AssistanceRequest) -> MatchPreviewResult:
    """Score and rank all eligible, available organization volunteers for a request."""
    required_skills = list(
        db.execute(
            select(Skill.id, Skill.name)
            .join(RequestRequiredSkill, RequestRequiredSkill.skill_id == Skill.id)
            .where(RequestRequiredSkill.request_id == request.id)
            .order_by(Skill.name)
        )
    )
    required_skill_ids = [row.id for row in required_skills]
    required_skill_names = [row.name for row in required_skills]
    required_skill_set = set(required_skill_ids)

    assignments = list(
        db.scalars(
            select(VolunteerAssignment).where(VolunteerAssignment.request_id == request.id)
        )
    )
    filled_slots = sum(1 for a in assignments if a.status in FILLED_ASSIGNMENT_STATES)
    open_invitations = sum(1 for a in assignments if a.status == "invited")
    remaining_slots = max(request.requested_volunteer_count - filled_slots, 0)

    already_on_request_ids = {a.volunteer_user_account_id for a in assignments}
    excluded_ids = set(
        db.scalars(
            select(RequestVolunteerExclusion.volunteer_user_account_id).where(
                RequestVolunteerExclusion.request_id == request.id
            )
        )
    )
    busy_elsewhere_ids = set(
        db.scalars(
            select(VolunteerAssignment.volunteer_user_account_id).where(
                VolunteerAssignment.status.in_(ACTIVE_ASSIGNMENT_STATES)
            )
        )
    )

    volunteer_rows = list(
        db.execute(
            select(UserAccount, VolunteerProfile)
            .join(VolunteerProfile, VolunteerProfile.user_account_id == UserAccount.id)
            .where(
                UserAccount.organization_id == request.organization_id,
                UserAccount.role == "volunteer",
                UserAccount.is_active.is_(True),
                VolunteerProfile.is_available.is_(True),
            )
        )
    )
    eligible_rows = [
        (account, profile)
        for account, profile in volunteer_rows
        if account.id not in already_on_request_ids
        and account.id not in excluded_ids
        and account.id not in busy_elsewhere_ids
    ]

    eligible_ids = [account.id for account, _ in eligible_rows]
    skills_by_volunteer: dict[UUID, set[UUID]] = {vid: set() for vid in eligible_ids}
    if eligible_ids:
        for vid, sid in db.execute(
            select(VolunteerSkill.user_account_id, VolunteerSkill.skill_id).where(
                VolunteerSkill.user_account_id.in_(eligible_ids)
            )
        ):
            skills_by_volunteer[vid].add(sid)

    exp_by_volunteer: dict[UUID, int] = {}
    if eligible_ids and request.need_type is not None:
        for vid, count in db.execute(
            select(
                VolunteerExperience.user_account_id,
                VolunteerExperience.completed_task_count,
            ).where(
                VolunteerExperience.user_account_id.in_(eligible_ids),
                VolunteerExperience.need_type == request.need_type,
            )
        ):
            exp_by_volunteer[vid] = count

    private_details = db.get(RequestPrivateDetails, request.id)
    request_coords: tuple[float, float] | None = (
        (private_details.latitude, private_details.longitude)
        if private_details is not None
        and private_details.latitude is not None
        and private_details.longitude is not None
        else None
    )

    distances_by_volunteer: dict[UUID, float | None] = {}
    osrm_available = True
    if request_coords is not None:
        routable_ids: list[UUID] = []
        origins: list[tuple[float, float]] = []
        for account, profile in eligible_rows:
            if profile.latitude is not None and profile.longitude is not None:
                routable_ids.append(account.id)
                origins.append((profile.latitude, profile.longitude))
        if origins:
            routed_distances, osrm_available = _batched_road_distances_km(origins, request_coords)
            for vid, dist_km in zip(routable_ids, routed_distances):
                distances_by_volunteer[vid] = dist_km

    scored: list[tuple[int, RankedCandidate]] = []
    for account, profile in eligible_rows:
        vol_skills = skills_by_volunteer.get(account.id, set())
        if required_skills:
            matched = [name for sid, name in required_skills if sid in vol_skills]
            missing = [name for sid, name in required_skills if sid not in vol_skills]
            matched_count = len(matched)
            skill_score = round((matched_count / len(required_skills)) * 100.0, 2)
        else:
            matched = []
            missing = []
            matched_count = 0
            skill_score = 100.0

        distance_km = distances_by_volunteer.get(account.id)
        distance_score = score_distance_km(distance_km)
        completed_count = exp_by_volunteer.get(account.id, 0)
        experience_score = score_experience(completed_count)
        total_score = round(
            0.40 * skill_score + 0.40 * distance_score + 0.20 * experience_score,
            2,
        )

        scored.append(
            (
                matched_count,
                RankedCandidate(
                    rank=0,
                    volunteer_id=account.id,
                    name=profile.name,
                    email=account.email,
                    phone=profile.phone,
                    address=profile.address,
                    has_coordinates=(
                        profile.latitude is not None and profile.longitude is not None
                    ),
                    matched_skills=matched,
                    missing_skills=missing,
                    completed_task_count=completed_count,
                    distance_km=distance_km,
                    skill_score=skill_score,
                    distance_score=distance_score,
                    experience_score=experience_score,
                    total_score=total_score,
                ),
            )
        )

    any_skill_match = bool(required_skill_set) and any(count > 0 for count, _ in scored)
    scored.sort(
        key=lambda item: (
            0 if (not any_skill_match or item[0] > 0) else 1,
            -item[1].total_score,
            -item[1].skill_score,
            item[1].distance_km if item[1].distance_km is not None else float("inf"),
            -item[1].experience_score,
            str(item[1].volunteer_id),
        )
    )

    ranked_candidates = [
        RankedCandidate(
            rank=index,
            volunteer_id=candidate.volunteer_id,
            name=candidate.name,
            email=candidate.email,
            phone=candidate.phone,
            address=candidate.address,
            has_coordinates=candidate.has_coordinates,
            matched_skills=candidate.matched_skills,
            missing_skills=candidate.missing_skills,
            completed_task_count=candidate.completed_task_count,
            distance_km=candidate.distance_km,
            skill_score=candidate.skill_score,
            distance_score=candidate.distance_score,
            experience_score=candidate.experience_score,
            total_score=candidate.total_score,
        )
        for index, (_, candidate) in enumerate(scored, start=1)
    ]

    return MatchPreviewResult(
        candidates=ranked_candidates,
        filled_slots=filled_slots,
        remaining_slots=remaining_slots,
        open_invitations=open_invitations,
        osrm_available=osrm_available,
        request_has_coordinates=request_coords is not None,
        required_skill_names=required_skill_names,
    )


def auto_advance_matching(db: Session, request: AssistanceRequest) -> list[VolunteerAssignment]:
    """Automatically invite the next ranked batch when a matched request has no open invitations."""
    if request.status != "matched":
        return []

    assignments = list(
        db.scalars(
            select(VolunteerAssignment)
            .where(VolunteerAssignment.request_id == request.id)
            .with_for_update()
        )
    )
    filled_count = sum(1 for a in assignments if a.status in FILLED_ASSIGNMENT_STATES)
    open_invited = sum(1 for a in assignments if a.status == "invited")
    if filled_count >= request.requested_volunteer_count or open_invited > 0:
        return []

    preview = compute_match_preview(db, request)
    if not preview.candidates:
        return []

    batch_size = request.invitation_batch_size or DEFAULT_INVITATION_BATCH_SIZE
    return create_invitation_batch(
        db,
        request,
        [candidate.volunteer_id for candidate in preview.candidates],
        batch_size,
    )
