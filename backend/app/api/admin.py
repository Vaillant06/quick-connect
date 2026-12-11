"""Platform administrator organization and coordinator management."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.auth import current_session, get_db, password_hash
from app.models import Organization, OrganizationPhoneNumber, UserAccount, UserSession

router = APIRouter(prefix="/admin", tags=["platform administration"])


class OrganizationInput(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    phone_numbers: list[str] = Field(min_length=2)


class OrganizationView(BaseModel):
    id: UUID
    name: str
    is_active: bool
    phone_numbers: list[str]
    has_coordinator: bool


class OrganizationPhoneNumbersInput(BaseModel):
    phone_numbers: list[str] = Field(min_length=2)


class CoordinatorInput(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=128)


class CoordinatorView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organization_id: UUID
    email: str
    role: str
    is_active: bool


def platform_admin(
    authenticated: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> UserAccount:
    account, _ = authenticated
    if account.role != "platform_admin":
        raise HTTPException(status_code=403, detail="Platform administrator access required")
    return account


def clean_phone_numbers(phone_numbers: list[str]) -> list[str]:
    cleaned = [number.strip() for number in phone_numbers]
    if any(len(number) < 7 or len(number) > 32 for number in cleaned):
        raise HTTPException(status_code=422, detail="Phone numbers must be 7 to 32 characters")
    if len(set(cleaned)) != len(cleaned):
        raise HTTPException(status_code=422, detail="Organization phone numbers must be unique")
    return cleaned


def organization_view(db: Session, organization: Organization) -> OrganizationView:
    numbers = db.scalars(
        select(OrganizationPhoneNumber.phone_number)
        .where(OrganizationPhoneNumber.organization_id == organization.id)
        .order_by(OrganizationPhoneNumber.phone_number)
    )
    return OrganizationView(
        id=organization.id,
        name=organization.name,
        is_active=organization.is_active,
        phone_numbers=list(numbers),
        has_coordinator=bool(
            db.scalar(
                select(UserAccount.id)
                .where(
                    UserAccount.organization_id == organization.id,
                    UserAccount.role == "coordinator",
                )
                .limit(1)
            )
        ),
    )


@router.post(
    "/organizations",
    response_model=OrganizationView,
    status_code=status.HTTP_201_CREATED,
)
def create_organization(
    payload: OrganizationInput,
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> OrganizationView:
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Organization name must contain at least 2 characters")
    if db.scalar(select(Organization.id).where(Organization.name.ilike(name))):
        raise HTTPException(status_code=409, detail="Organization name already exists")
    phone_numbers = clean_phone_numbers(payload.phone_numbers)
    organization = Organization(name=name)
    db.add(organization)
    db.flush()
    db.add_all(
        [
            OrganizationPhoneNumber(organization_id=organization.id, phone_number=number)
            for number in phone_numbers
        ]
    )
    db.commit()
    db.refresh(organization)
    return organization_view(db, organization)


@router.get("/organizations", response_model=list[OrganizationView])
def list_organizations(
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[OrganizationView]:
    organizations = db.scalars(select(Organization).order_by(Organization.name))
    return [organization_view(db, organization) for organization in organizations]


@router.put("/organizations/{organization_id}/phone-numbers", response_model=OrganizationView)
def replace_organization_phone_numbers(
    organization_id: UUID,
    payload: OrganizationPhoneNumbersInput,
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> OrganizationView:
    organization = db.get(Organization, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    phone_numbers = clean_phone_numbers(payload.phone_numbers)
    db.execute(
        delete(OrganizationPhoneNumber).where(
            OrganizationPhoneNumber.organization_id == organization.id
        )
    )
    db.add_all(
        [
            OrganizationPhoneNumber(organization_id=organization.id, phone_number=number)
            for number in phone_numbers
        ]
    )
    db.commit()
    return organization_view(db, organization)


@router.post(
    "/organizations/{organization_id}/coordinators",
    response_model=CoordinatorView,
    status_code=status.HTTP_201_CREATED,
)
def create_coordinator(
    organization_id: UUID,
    payload: CoordinatorInput,
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> UserAccount:
    organization = db.get(Organization, organization_id)
    if organization is None or not organization.is_active:
        raise HTTPException(status_code=404, detail="Active organization not found")
    if db.scalar(
        select(UserAccount.id).where(
            UserAccount.organization_id == organization.id,
            UserAccount.role == "coordinator",
        )
    ):
        raise HTTPException(status_code=409, detail="This organization already has a coordinator")

    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    if db.scalar(select(UserAccount.id).where(UserAccount.email == email)):
        raise HTTPException(status_code=409, detail="Email address already exists")

    coordinator = UserAccount(
        organization_id=organization.id,
        email=email,
        password_hash=password_hash.hash(payload.password),
        role="coordinator",
    )
    db.add(coordinator)
    db.commit()
    db.refresh(coordinator)
    return coordinator
