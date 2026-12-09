"""Add minimal closure audit events and request retention timestamps.

Revision ID: 0010_retention
Revises: 0009_cancellation
Create Date: 2026-12-09
"""

from datetime import datetime, timezone
from typing import Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision: str = "0010_retention"
down_revision: Union[str, None] = "0009_cancellation"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assistance_requests",
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "audit_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=16), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "event_type IN ('completed', 'rejected', 'cancelled')",
            name="ck_audit_events_event_type",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_id", "event_type", name="uq_audit_event_request_type"),
    )
    op.create_index("ix_audit_events_request_id", "audit_events", ["request_id"])
    op.create_index("ix_audit_events_occurred_at", "audit_events", ["occurred_at"])

    connection = op.get_bind()
    legacy_closed = connection.execute(
        sa.text(
            "SELECT id, status FROM assistance_requests "
            "WHERE status IN ('completed', 'rejected', 'cancelled')"
        )
    ).mappings().all()
    migrated_at = datetime.now(timezone.utc)
    if legacy_closed:
        event_table = sa.table(
            "audit_events",
            sa.column("id", sa.Uuid()),
            sa.column("request_id", sa.Uuid()),
            sa.column("event_type", sa.String(16)),
            sa.column("occurred_at", sa.DateTime(timezone=True)),
        )
        op.bulk_insert(
            event_table,
            [
                {
                    "id": uuid4(),
                    "request_id": row["id"],
                    "event_type": row["status"],
                    "occurred_at": migrated_at,
                }
                for row in legacy_closed
            ],
        )
        connection.execute(
            sa.text(
                "UPDATE assistance_requests SET closed_at = :closed_at "
                "WHERE status IN ('completed', 'rejected', 'cancelled')"
            ),
            {"closed_at": migrated_at},
        )
        connection.execute(
            sa.text(
                "DELETE FROM request_private_details "
                "WHERE request_id IN (SELECT id FROM assistance_requests "
                "WHERE status IN ('completed', 'rejected', 'cancelled'))"
            )
        )
        connection.execute(
            sa.text(
                "DELETE FROM volunteer_assignments "
                "WHERE request_id IN (SELECT id FROM assistance_requests "
                "WHERE status IN ('completed', 'rejected', 'cancelled'))"
            )
        )


def downgrade() -> None:
    op.drop_index("ix_audit_events_occurred_at", table_name="audit_events")
    op.drop_index("ix_audit_events_request_id", table_name="audit_events")
    op.drop_table("audit_events")
    op.drop_column("assistance_requests", "closed_at")
