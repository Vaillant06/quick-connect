"""Record coordinator request cancellation and reason.

Revision ID: 0009_cancellation
Revises: 0008_assignments
Create Date: 2026-12-09
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009_cancellation"
down_revision: Union[str, None] = "0008_assignments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assistance_requests",
        sa.Column("cancellation_reason", sa.Text(), nullable=True),
    )
    op.add_column(
        "assistance_requests",
        sa.Column("cancelled_by_account_id", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "assistance_requests",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_assistance_requests_canceller",
        "assistance_requests",
        "user_accounts",
        ["cancelled_by_account_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_assistance_requests_canceller", "assistance_requests", type_="foreignkey"
    )
    op.drop_column("assistance_requests", "cancelled_at")
    op.drop_column("assistance_requests", "cancelled_by_account_id")
    op.drop_column("assistance_requests", "cancellation_reason")
