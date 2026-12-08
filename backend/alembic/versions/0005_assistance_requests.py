"""Add public and coordinator request intake.

Revision ID: 0005_requests
Revises: 0004_org_phones
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_requests"
down_revision: Union[str, None] = "0004_org_phones"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistance_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("organization_id", sa.Uuid(), nullable=True),
        sa.Column("submitted_by_account_id", sa.Uuid(), nullable=True),
        sa.Column("source", sa.String(length=16), nullable=False),
        sa.Column("claim_state", sa.String(length=16), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("requested_volunteer_count", sa.Integer(), nullable=False),
        sa.Column("need_type", sa.String(length=32), nullable=True),
        sa.Column("urgency", sa.String(length=16), nullable=True),
        sa.Column("status", sa.String(length=32), server_default="pending", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("source IN ('public', 'phone')", name="ck_assistance_requests_source"),
        sa.CheckConstraint(
            "status IN ('pending', 'ready_for_matching', 'matched', 'accepted', "
            "'in_progress', 'completed', 'rejected', 'cancelled')",
            name="ck_assistance_requests_status",
        ),
        sa.CheckConstraint("claim_state IN ('available', 'claimed')", name="ck_assistance_requests_claim_state"),
        sa.CheckConstraint(
            "(source = 'public' AND organization_id IS NULL AND claim_state = 'available') OR "
            "(source = 'phone' AND organization_id IS NOT NULL AND claim_state = 'claimed')",
            name="ck_assistance_requests_source_owner",
        ),
        sa.CheckConstraint(
            "(source = 'public' AND submitted_by_account_id IS NULL) OR "
            "(source = 'phone' AND submitted_by_account_id IS NOT NULL)",
            name="ck_assistance_requests_source_creator",
        ),
        sa.CheckConstraint("requested_volunteer_count > 0", name="ck_assistance_requests_volunteer_count"),
        sa.CheckConstraint(
            "need_type IS NULL OR need_type IN ('healthcare', 'education', 'food', 'disaster_relief')",
            name="ck_assistance_requests_need_type",
        ),
        sa.CheckConstraint(
            "urgency IS NULL OR urgency IN ('low', 'medium', 'high')",
            name="ck_assistance_requests_urgency",
        ),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"]),
        sa.ForeignKeyConstraint(["submitted_by_account_id"], ["user_accounts.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_assistance_requests_organization_id", "assistance_requests", ["organization_id"])
    op.create_table(
        "request_private_details",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("location_text", sa.Text(), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("callback_phone", sa.String(length=32), nullable=True),
        sa.CheckConstraint(
            "(latitude IS NULL AND longitude IS NULL) OR "
            "(latitude IS NOT NULL AND longitude IS NOT NULL)",
            name="ck_request_private_details_coordinate_pair",
        ),
        sa.CheckConstraint(
            "location_text IS NOT NULL OR latitude IS NOT NULL",
            name="ck_request_private_details_location_present",
        ),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("request_id"),
    )
    op.create_table(
        "request_suggested_skills",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["request_id"], ["assistance_requests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["skill_id"], ["skills.id"]),
        sa.PrimaryKeyConstraint("request_id", "skill_id"),
    )


def downgrade() -> None:
    op.drop_table("request_suggested_skills")
    op.drop_table("request_private_details")
    op.drop_index("ix_assistance_requests_organization_id", table_name="assistance_requests")
    op.drop_table("assistance_requests")
