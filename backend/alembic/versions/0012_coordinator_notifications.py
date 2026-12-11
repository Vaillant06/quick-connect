"""Add coordinator in-platform notification inbox.

Revision ID: 0012_coordinator_notifications
Revises: 0011_notifications
Create Date: 2026-12-11
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0012_coordinator_notifications"
down_revision: Union[str, None] = "0011_notifications"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "coordinator_notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("recipient_user_account_id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "event_type IN ('public_request_available')",
            name="ck_coordinator_notifications_event_type",
        ),
        sa.ForeignKeyConstraint(
            ["recipient_user_account_id"], ["user_accounts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_coordinator_notifications_recipient_created",
        "coordinator_notifications",
        ["recipient_user_account_id", "created_at"],
    )
    op.create_index(
        "ix_coordinator_notifications_request_id",
        "coordinator_notifications",
        ["request_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_coordinator_notifications_request_id", table_name="coordinator_notifications")
    op.drop_index(
        "ix_coordinator_notifications_recipient_created", table_name="coordinator_notifications"
    )
    op.drop_table("coordinator_notifications")
