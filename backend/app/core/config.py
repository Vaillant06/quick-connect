"""Environment-based application settings."""

import os

from dotenv import load_dotenv

load_dotenv()


APP_NAME = os.getenv("APP_NAME", "QuickConnect API")
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://quickconnect:quickconnect@localhost:5433/quickconnect",
)
MAILTRAP_HOST = os.getenv("MAILTRAP_HOST", "sandbox.smtp.mailtrap.io")
MAILTRAP_PORT = int(os.getenv("MAILTRAP_PORT", "2525"))
MAILTRAP_USERNAME = os.getenv("MAILTRAP_USERNAME", "")
MAILTRAP_PASSWORD = os.getenv("MAILTRAP_PASSWORD", "")
MAIL_FROM = os.getenv("MAIL_FROM", "QuickConnect <no-reply@example.com>")
FRONTEND_BASE_URL = os.getenv("FRONTEND_BASE_URL", "http://localhost:5173").rstrip("/")


def sqlalchemy_database_url() -> str:
    """Use the installed psycopg v3 driver with SQLAlchemy and Alembic."""
    if DATABASE_URL.startswith("postgresql://"):
        return DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)
    return DATABASE_URL
