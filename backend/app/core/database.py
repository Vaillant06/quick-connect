"""SQLAlchemy engine and PostgreSQL connectivity check."""

from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import sqlalchemy_database_url

engine = create_engine(
    sqlalchemy_database_url(),
    pool_pre_ping=True,
    connect_args={"connect_timeout": 2},
)


def database_is_available() -> bool:
    """Return whether PostgreSQL responds to a simple query."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        return False
