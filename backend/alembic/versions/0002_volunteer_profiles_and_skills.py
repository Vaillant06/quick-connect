"""Add volunteer profiles, skills, and experience aggregates.

Revision ID: 0002_volunteer
Revises: 0001_initial
Create Date: 2026-12-05
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_volunteer"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "volunteer_profiles",
        sa.Column("user_account_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("date_of_birth", sa.Date(), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.Column("is_available", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_account_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_account_id"),
    )
    op.create_table(
        "skills",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "volunteer_skills",
        sa.Column("user_account_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_account_id"], ["volunteer_profiles.user_account_id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["skill_id"], ["skills.id"]),
        sa.PrimaryKeyConstraint("user_account_id", "skill_id"),
    )
    op.create_table(
        "volunteer_experience",
        sa.Column("user_account_id", sa.Uuid(), nullable=False),
        sa.Column("need_type", sa.String(length=32), nullable=False),
        sa.Column("completed_task_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "need_type IN ('healthcare', 'education', 'food', 'disaster_relief')",
            name="ck_volunteer_experience_need_type",
        ),
        sa.CheckConstraint(
            "completed_task_count >= 0", name="ck_volunteer_experience_count_nonnegative"
        ),
        sa.ForeignKeyConstraint(
            ["user_account_id"], ["volunteer_profiles.user_account_id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_account_id", "need_type"),
    )


def downgrade() -> None:
    op.drop_table("volunteer_experience")
    op.drop_table("volunteer_skills")
    op.drop_table("skills")
    op.drop_table("volunteer_profiles")
