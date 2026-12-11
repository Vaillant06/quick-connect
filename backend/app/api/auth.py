"""Password login and revocable bearer sessions."""

from datetime import datetime, timedelta, timezone
import hashlib
import logging
import secrets
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import FRONTEND_BASE_URL
from app.core.database import engine
from app.models import PasswordResetToken, UserAccount, UserSession
from app.services.email_service import mailtrap_configured, send_password_reset_email

router = APIRouter(prefix="/auth", tags=["authentication"])
password_hash = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)
SESSION_HOURS = 12
PASSWORD_RESET_MINUTES = 30
PASSWORD_RESET_REQUEST_MESSAGE = "If an active volunteer account uses that email, password reset instructions will be sent."
logger = logging.getLogger(__name__)


class LoginInput(BaseModel):
    email: str
    password: str


class PasswordResetRequest(BaseModel):
    email: str


class PasswordResetConfirm(BaseModel):
    token: str
    password: str = Field(min_length=12, max_length=128)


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


@router.post("/password-reset", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(
    payload: PasswordResetRequest,
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str]:
    if not mailtrap_configured():
        raise HTTPException(status_code=503, detail="Password reset email is not configured")

    email = payload.email.strip().lower()
    if "@" not in email:
        return {"message": PASSWORD_RESET_REQUEST_MESSAGE}
    account = db.scalar(
        select(UserAccount).where(
            UserAccount.email == email,
            UserAccount.role == "volunteer",
            UserAccount.is_active.is_(True),
        )
    )
    if account is None:
        return {"message": PASSWORD_RESET_REQUEST_MESSAGE}

    now = datetime.now(timezone.utc)
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.expires_at <= now))
    latest = db.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.user_account_id == account.id,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.created_at.desc())
    )
    if latest and latest.created_at > now - timedelta(minutes=1):
        db.commit()
        return {"message": PASSWORD_RESET_REQUEST_MESSAGE}

    for old_token in db.scalars(
        select(PasswordResetToken).where(
            PasswordResetToken.user_account_id == account.id,
            PasswordResetToken.used_at.is_(None),
        )
    ):
        old_token.used_at = now

    token = secrets.token_urlsafe(32)
    reset_token = PasswordResetToken(
        user_account_id=account.id,
        token_hash=token_digest(token),
        expires_at=now + timedelta(minutes=PASSWORD_RESET_MINUTES),
    )
    db.add(reset_token)
    db.commit()

    reset_url = f"{FRONTEND_BASE_URL}/reset-password?{urlencode({'token': token})}"
    try:
        send_password_reset_email(account.email, reset_url)
    except Exception:
        logger.exception("Unable to send volunteer password reset email")
        reset_token.used_at = datetime.now(timezone.utc)
        db.commit()
    return {"message": PASSWORD_RESET_REQUEST_MESSAGE}


@router.post("/password-reset/confirm")
def confirm_password_reset(
    payload: PasswordResetConfirm,
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str]:
    now = datetime.now(timezone.utc)
    reset_token = db.scalar(
        select(PasswordResetToken)
        .where(
            PasswordResetToken.token_hash == token_digest(payload.token),
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now,
        )
        .with_for_update()
    )
    if reset_token is None:
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired")

    account = db.get(UserAccount, reset_token.user_account_id)
    if account is None or account.role != "volunteer" or not account.is_active:
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired")
    account.password_hash = password_hash.hash(payload.password)
    reset_token.used_at = now
    for session_row in db.scalars(
        select(UserSession).where(
            UserSession.user_account_id == account.id,
            UserSession.revoked_at.is_(None),
        )
    ):
        session_row.revoked_at = now
    db.commit()
    return {"message": "Password reset. Sign in with your new password."}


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
