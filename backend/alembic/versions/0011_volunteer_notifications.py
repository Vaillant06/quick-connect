"""Add the volunteer in-platform notification inbox.

Revision ID: 0011_notifications
Revises: 0010_retention
Create Date: 2026-12-09
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0011_notifications"
down_revision: Union[str, None] = "0010_retention"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "volunteer_notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("recipient_user_account_id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=24), nullable=False),
        sa.Column("invitation_round", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "event_type IN ('invitation', 'assignment_awarded', 'not_selected', 'request_cancelled')",
            name="ck_volunteer_notifications_event_type",
        ),
        sa.ForeignKeyConstraint(
            ["recipient_user_account_id"], ["user_accounts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_volunteer_notifications_recipient_created",
        "volunteer_notifications",
        ["recipient_user_account_id", "created_at"],
    )
    op.create_index(
        "ix_volunteer_notifications_request_id", "volunteer_notifications", ["request_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_volunteer_notifications_request_id", table_name="volunteer_notifications")
    op.drop_index(
        "ix_volunteer_notifications_recipient_created", table_name="volunteer_notifications"
    )
    op.drop_table("volunteer_notifications")
