"""Platform administrator organization and coordinator management."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_session, get_db, password_hash
from app.models import Organization, UserAccount, UserSession

router = APIRouter(prefix="/admin", tags=["platform administration"])


class OrganizationInput(BaseModel):
    name: str = Field(min_length=2, max_length=160)


class OrganizationView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    is_active: bool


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


@router.post(
    "/organizations",
    response_model=OrganizationView,
    status_code=status.HTTP_201_CREATED,
)
def create_organization(
    payload: OrganizationInput,
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> Organization:
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Organization name must contain at least 2 characters")
    if db.scalar(select(Organization.id).where(Organization.name.ilike(name))):
        raise HTTPException(status_code=409, detail="Organization name already exists")
    organization = Organization(name=name)
    db.add(organization)
    db.commit()
    db.refresh(organization)
    return organization


@router.get("/organizations", response_model=list[OrganizationView])
def list_organizations(
    _: Annotated[UserAccount, Depends(platform_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Organization]:
    return list(db.scalars(select(Organization).order_by(Organization.name)))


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
