"""Administrative setup commands."""

import getpass
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import password_hash
from app.database import engine
from app.models import UserAccount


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


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] != "create-admin":
        raise SystemExit("Usage: python -m app.cli create-admin")
    create_admin()
