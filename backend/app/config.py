"""Environment-based application settings."""

import os

from dotenv import load_dotenv

load_dotenv()


APP_NAME = os.getenv("APP_NAME", "QuickConnect API")
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://quickconnect:quickconnect@localhost:5433/quickconnect",
)


def sqlalchemy_database_url() -> str:
    """Use the installed psycopg v3 driver with SQLAlchemy and Alembic."""
    if DATABASE_URL.startswith("postgresql://"):
        return DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)
    return DATABASE_URL
