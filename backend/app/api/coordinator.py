"""Coordinator operations for the shared skill catalogue and volunteers."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import current_session, get_db, password_hash
from app.models import Skill, UserAccount, UserSession, VolunteerProfile, VolunteerSkill

router = APIRouter(prefix="/coordinator", tags=["coordinator"])


class SkillInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class SkillView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class VolunteerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    date_of_birth: date
    phone: str = Field(min_length=1, max_length=32)
    address: str = Field(min_length=1)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=128)
    skill_ids: list[UUID] = Field(default_factory=list)


class VolunteerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    date_of_birth: date | None = None
    phone: str | None = Field(default=None, min_length=1, max_length=32)
    address: str | None = Field(default=None, min_length=1)
    email: str | None = Field(default=None, min_length=3, max_length=320)
    skill_ids: list[UUID] | None = None
    is_available: bool | None = None


class VolunteerView(BaseModel):
    id: UUID
    name: str
    date_of_birth: date
    phone: str
    address: str
    email: str
    skill_ids: list[UUID]
    skill_names: list[str]
    is_available: bool


def current_coordinator(
    authenticated: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> UserAccount:
    account, _ = authenticated
    if account.role != "coordinator":
        raise HTTPException(status_code=403, detail="Coordinator access required")
    return account


def normalized_email(value: str) -> str:
    email = value.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    return email


def checked_skills(db: Session, skill_ids: list[UUID]) -> list[Skill]:
    if len(set(skill_ids)) != len(skill_ids):
        raise HTTPException(status_code=422, detail="Duplicate skills are not allowed")
    skills = list(db.scalars(select(Skill).where(Skill.id.in_(skill_ids), Skill.is_active.is_(True)))) if skill_ids else []
    if len(skills) != len(skill_ids):
        raise HTTPException(status_code=422, detail="One or more skills are invalid or inactive")
    return skills


def volunteer_view(db: Session, account: UserAccount, profile: VolunteerProfile) -> VolunteerView:
    skills = list(
        db.scalars(
            select(Skill)
            .join(VolunteerSkill, VolunteerSkill.skill_id == Skill.id)
            .where(VolunteerSkill.user_account_id == account.id)
            .order_by(Skill.name)
        )
    )
    return VolunteerView(
        id=account.id,
        name=profile.name,
        date_of_birth=profile.date_of_birth,
        phone=profile.phone,
        address=profile.address,
        email=account.email,
        skill_ids=[skill.id for skill in skills],
        skill_names=[skill.name for skill in skills],
        is_available=profile.is_available,
    )


def get_volunteer(db: Session, coordinator: UserAccount, volunteer_id: UUID):
    account = db.scalar(
        select(UserAccount).where(
            UserAccount.id == volunteer_id,
            UserAccount.organization_id == coordinator.organization_id,
            UserAccount.role == "volunteer",
        )
    )
    if account is None:
        raise HTTPException(status_code=404, detail="Volunteer not found")
    profile = db.get(VolunteerProfile, account.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Volunteer profile not found")
    return account, profile


@router.get("/skills", response_model=list[SkillView])
def list_skills(
    _: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Skill]:
    return list(db.scalars(select(Skill).where(Skill.is_active.is_(True)).order_by(Skill.name)))


@router.post("/skills", response_model=SkillView, status_code=status.HTTP_201_CREATED)
def create_skill(
    payload: SkillInput,
    _: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> Skill:
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Skill name must contain at least 2 characters")
    if db.scalar(select(Skill.id).where(Skill.name.ilike(name))):
        raise HTTPException(status_code=409, detail="Skill already exists")
    skill = Skill(name=name)
    db.add(skill)
    db.commit()
    db.refresh(skill)
    return skill


@router.post("/volunteers", response_model=VolunteerView, status_code=status.HTTP_201_CREATED)
def create_volunteer(
    payload: VolunteerCreate,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerView:
    if payload.date_of_birth >= date.today():
        raise HTTPException(status_code=422, detail="Date of birth must be in the past")
    email = normalized_email(payload.email)
    if db.scalar(select(UserAccount.id).where(UserAccount.email == email)):
        raise HTTPException(status_code=409, detail="Email address already exists")
    skills = checked_skills(db, payload.skill_ids)

    account = UserAccount(
        organization_id=coordinator.organization_id,
        email=email,
        password_hash=password_hash.hash(payload.password),
        role="volunteer",
    )
    db.add(account)
    db.flush()
    profile = VolunteerProfile(
        user_account_id=account.id,
        name=payload.name.strip(),
        date_of_birth=payload.date_of_birth,
        phone=payload.phone.strip(),
        address=payload.address.strip(),
    )
    db.add(profile)
    db.add_all([VolunteerSkill(user_account_id=account.id, skill_id=skill.id) for skill in skills])
    db.commit()
    return volunteer_view(db, account, profile)


@router.get("/volunteers", response_model=list[VolunteerView])
def list_volunteers(
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> list[VolunteerView]:
    rows = db.execute(
        select(UserAccount, VolunteerProfile)
        .join(VolunteerProfile, VolunteerProfile.user_account_id == UserAccount.id)
        .where(
            UserAccount.organization_id == coordinator.organization_id,
            UserAccount.role == "volunteer",
        )
        .order_by(VolunteerProfile.name)
    )
    return [volunteer_view(db, account, profile) for account, profile in rows]


@router.get("/volunteers/{volunteer_id}", response_model=VolunteerView)
def read_volunteer(
    volunteer_id: UUID,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerView:
    account, profile = get_volunteer(db, coordinator, volunteer_id)
    return volunteer_view(db, account, profile)


@router.patch("/volunteers/{volunteer_id}", response_model=VolunteerView)
def update_volunteer(
    volunteer_id: UUID,
    payload: VolunteerUpdate,
    coordinator: Annotated[UserAccount, Depends(current_coordinator)],
    db: Annotated[Session, Depends(get_db)],
) -> VolunteerView:
    account, profile = get_volunteer(db, coordinator, volunteer_id)
    changes = payload.model_dump(exclude_unset=True)

    null_fields = [field for field, value in changes.items() if value is None and field != "skill_ids"]
    if null_fields:
        raise HTTPException(status_code=422, detail="Volunteer details cannot be cleared")

    if "date_of_birth" in changes and changes["date_of_birth"] >= date.today():
        raise HTTPException(status_code=422, detail="Date of birth must be in the past")
    if "email" in changes:
        email = normalized_email(changes["email"])
        existing = db.scalar(
            select(UserAccount.id).where(UserAccount.email == email, UserAccount.id != account.id)
        )
        if existing:
            raise HTTPException(status_code=409, detail="Email address already exists")
        account.email = email
    if "skill_ids" in changes:
        skills = checked_skills(db, changes.pop("skill_ids") or [])
        db.query(VolunteerSkill).filter(VolunteerSkill.user_account_id == account.id).delete()
        db.add_all([VolunteerSkill(user_account_id=account.id, skill_id=skill.id) for skill in skills])

    for field in ("name", "date_of_birth", "phone", "address", "is_available"):
        if field in changes:
            value = changes[field]
            setattr(profile, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    return volunteer_view(db, account, profile)
