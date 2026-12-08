"""Add coordinator request verification and required skills.

Revision ID: 0007_verify
Revises: 0006_claims
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_verify"
down_revision: Union[str, None] = "0006_claims"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assistance_requests",
        sa.Column("verified_by_account_id", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "assistance_requests",
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("assistance_requests", sa.Column("rejection_reason", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_assistance_requests_verifier",
        "assistance_requests",
        "user_accounts",
        ["verified_by_account_id"],
        ["id"],
    )
    op.create_check_constraint(
        "ck_assistance_requests_rejection_reason",
        "assistance_requests",
        "status != 'rejected' OR rejection_reason IS NOT NULL",
    )
    op.create_check_constraint(
        "ck_assistance_requests_verified_fields",
        "assistance_requests",
        "status NOT IN ('ready_for_matching', 'matched', 'accepted', 'in_progress', 'completed') OR "
        "(verified_by_account_id IS NOT NULL AND verified_at IS NOT NULL "
        "AND need_type IS NOT NULL AND urgency IS NOT NULL)",
    )
    op.create_table(
        "request_required_skills",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["skill_id"], ["skills.id"]),
        sa.PrimaryKeyConstraint("request_id", "skill_id"),
    )


def downgrade() -> None:
    op.drop_table("request_required_skills")
    op.drop_constraint(
        "ck_assistance_requests_verified_fields", "assistance_requests", type_="check"
    )
    op.drop_constraint(
        "ck_assistance_requests_rejection_reason", "assistance_requests", type_="check"
    )
    op.drop_constraint(
        "fk_assistance_requests_verifier", "assistance_requests", type_="foreignkey"
    )
    op.drop_column("assistance_requests", "rejection_reason")
    op.drop_column("assistance_requests", "verified_at")
    op.drop_column("assistance_requests", "verified_by_account_id")
