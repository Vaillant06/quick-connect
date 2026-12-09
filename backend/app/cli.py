"""Administrative setup commands."""

import getpass
import sys
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import password_hash
from app.core.database import engine
from app.models import UserAccount, UserSession
from app.services.retention import cleanup_expired_records


def create_admin() -> None:
    email = input("Admin email: ").strip().lower()
    password = getpass.getpass("Admin password (minimum 12 characters): ")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters")
    if "@" not in email:
        raise SystemExit("Enter a valid email address")

    with Session(engine) as db:
        if db.scalar(select(UserAccount.id).where(UserAccount.role == "platform_admin")):
            raise SystemExit("A platform admin already exists")
        if db.scalar(select(UserAccount.id).where(UserAccount.email == email)):
            raise SystemExit("That email is already registered")
        db.add(
            UserAccount(
                email=email,
                password_hash=password_hash.hash(password),
                role="platform_admin",
                organization_id=None,
            )
        )
        db.commit()
    print("Platform admin created.")


def reset_admin() -> None:
    email = input("Admin email: ").strip().lower()
    password = getpass.getpass("New admin password (minimum 12 characters): ")
    confirmation = getpass.getpass("Confirm new password: ")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters")
    if password != confirmation:
        raise SystemExit("Passwords do not match")

    with Session(engine) as db:
        account = db.scalar(
            select(UserAccount).where(
                UserAccount.email == email,
                UserAccount.role == "platform_admin",
            )
        )
        if account is None:
            raise SystemExit("Platform admin account not found")
        account.password_hash = password_hash.hash(password)
        for session in db.scalars(
            select(UserSession).where(
                UserSession.user_account_id == account.id,
                UserSession.revoked_at.is_(None),
            )
        ):
            session.revoked_at = datetime.now(timezone.utc)
        db.commit()
    print("Platform admin password reset. Sign in with the new password.")


def cleanup_retention() -> None:
    with Session(engine) as db:
        request_count, audit_count = cleanup_expired_records(db)
    print(
        f"Deleted {request_count} expired request summaries and "
        f"{audit_count} expired audit events."
    )


if __name__ == "__main__":
    commands = {
        "create-admin": create_admin,
        "reset-admin": reset_admin,
        "cleanup-retention": cleanup_retention,
    }
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        raise SystemExit(
            "Usage: python -m app.cli create-admin | reset-admin | cleanup-retention"
        )
    commands[sys.argv[1]]()
