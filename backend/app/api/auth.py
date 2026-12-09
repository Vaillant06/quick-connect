"""Password login and revocable bearer sessions."""

from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import engine
from app.models import UserAccount, UserSession

router = APIRouter(prefix="/auth", tags=["authentication"])
password_hash = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)
SESSION_HOURS = 12


class LoginInput(BaseModel):
    email: str
    password: str


class AccountView(BaseModel):
    id: str
    email: str
    role: str
    organization_id: str | None


def get_db():
    with Session(engine) as db:
        yield db


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def current_session(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> tuple[UserAccount, UserSession]:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication required")

    session_row = db.scalar(
        select(UserSession).where(UserSession.token_hash == token_digest(credentials.credentials))
    )
    now = datetime.now(timezone.utc)
    if session_row is None or session_row.revoked_at is not None or session_row.expires_at <= now:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    account = db.get(UserAccount, session_row.user_account_id)
    if account is None or not account.is_active:
        raise HTTPException(status_code=401, detail="Account is inactive")
    return account, session_row


@router.post("/login")
def login(payload: LoginInput, db: Annotated[Session, Depends(get_db)]) -> dict[str, str | int]:
    email = payload.email.strip().lower()
    account = db.scalar(select(UserAccount).where(UserAccount.email == email))
    if account is None or not account.is_active or not password_hash.verify(
        payload.password, account.password_hash
    ):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    db.add(
        UserSession(
            user_account_id=account.id,
            token_hash=token_digest(token),
            expires_at=expires_at,
        )
    )
    db.commit()
    return {"access_token": token, "token_type": "bearer", "expires_in": SESSION_HOURS * 3600}


@router.get("/me", response_model=AccountView)
def get_me(
    authenticated: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
) -> AccountView:
    account, _ = authenticated
    return AccountView(
        id=str(account.id),
        email=account.email,
        role=account.role,
        organization_id=str(account.organization_id) if account.organization_id else None,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    authenticated: Annotated[tuple[UserAccount, UserSession], Depends(current_session)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    _, session_row = authenticated
    session_row.revoked_at = datetime.now(timezone.utc)
    db.commit()
