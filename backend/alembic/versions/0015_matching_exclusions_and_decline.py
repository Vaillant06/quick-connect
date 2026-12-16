"""Add request volunteer exclusions table and declined assignment status.

Revision ID: 0015_matching_exclusions
Revises: 0014_volunteer_coordinates
Create Date: 2026-12-16
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0015_matching_exclusions"
down_revision: Union[str, None] = "0014_volunteer_coordinates"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint(
        "ck_volunteer_assignments_status", "volunteer_assignments", type_="check"
    )
    op.create_check_constraint(
        "ck_volunteer_assignments_status",
        "volunteer_assignments",
        "status IN ('invited', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled')",
    )
    op.create_table(
        "request_volunteer_exclusions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("volunteer_user_account_id", sa.Uuid(), nullable=False),
        sa.Column("excluded_by_account_id", sa.Uuid(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["volunteer_user_account_id"], ["user_accounts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["excluded_by_account_id"], ["user_accounts.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "request_id",
            "volunteer_user_account_id",
            name="uq_request_volunteer_exclusion",
        ),
    )
    op.create_index(
        "ix_request_volunteer_exclusions_request_id",
        "request_volunteer_exclusions",
        ["request_id"],
    )
    op.create_index(
        "ix_request_volunteer_exclusions_volunteer_user_account_id",
        "request_volunteer_exclusions",
        ["volunteer_user_account_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_request_volunteer_exclusions_volunteer_user_account_id",
        table_name="request_volunteer_exclusions",
    )
    op.drop_index(
        "ix_request_volunteer_exclusions_request_id",
        table_name="request_volunteer_exclusions",
    )
    op.drop_table("request_volunteer_exclusions")
    op.drop_constraint(
        "ck_volunteer_assignments_status", "volunteer_assignments", type_="check"
    )
    op.create_check_constraint(
        "ck_volunteer_assignments_status",
        "volunteer_assignments",
        "status IN ('invited', 'accepted', 'in_progress', 'completed', 'cancelled')",
    )
