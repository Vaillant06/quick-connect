"""Minimal PostgreSQL connectivity check."""

import psycopg

from app.config import DATABASE_URL


def database_is_available() -> bool:
    """Return whether PostgreSQL responds to a simple query."""
    try:
        with psycopg.connect(DATABASE_URL, connect_timeout=2) as connection:
            connection.execute("SELECT 1")
        return True
    except psycopg.Error:
        return False
