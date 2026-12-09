"""Add volunteer invitation and assignment lifecycle records.

Revision ID: 0008_assignments
Revises: 0007_verify
Create Date: 2026-12-09
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_assignments"
down_revision: Union[str, None] = "0007_verify"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assistance_requests",
        sa.Column("invitation_batch_size", sa.Integer(), nullable=True),
    )
    op.add_column(
        "assistance_requests",
        sa.Column("invitation_round", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_check_constraint(
        "ck_assistance_requests_invitation_batch_size",
        "assistance_requests",
        "invitation_batch_size IS NULL OR invitation_batch_size > 0",
    )
    op.create_check_constraint(
        "ck_assistance_requests_invitation_round",
        "assistance_requests",
        "invitation_round >= 0",
    )
    op.create_table(
        "volunteer_assignments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("volunteer_user_account_id", sa.Uuid(), nullable=False),
        sa.Column("invitation_round", sa.Integer(), nullable=False),
        sa.Column("invitation_rank", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="invited", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('invited', 'accepted', 'in_progress', 'completed', 'cancelled')",
            name="ck_volunteer_assignments_status",
        ),
        sa.CheckConstraint("invitation_round > 0", name="ck_volunteer_assignments_round"),
        sa.CheckConstraint("invitation_rank > 0", name="ck_volunteer_assignments_rank"),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["volunteer_user_account_id"], ["user_accounts.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "request_id", "volunteer_user_account_id", name="uq_assignment_request_volunteer"
        ),
    )
    op.create_index("ix_volunteer_assignments_request_id", "volunteer_assignments", ["request_id"])
    op.create_index(
        "ix_volunteer_assignments_volunteer_user_account_id",
        "volunteer_assignments",
        ["volunteer_user_account_id"],
    )
    op.create_index(
        "uq_volunteer_assignments_one_active_per_volunteer",
        "volunteer_assignments",
        ["volunteer_user_account_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('invited', 'accepted', 'in_progress')"),
    )


def downgrade() -> None:
    op.drop_table("volunteer_assignments")
    op.drop_constraint(
        "ck_assistance_requests_invitation_round", "assistance_requests", type_="check"
    )
    op.drop_constraint(
        "ck_assistance_requests_invitation_batch_size", "assistance_requests", type_="check"
    )
    op.drop_column("assistance_requests", "invitation_round")
    op.drop_column("assistance_requests", "invitation_batch_size")
