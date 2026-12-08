"""Store organization phone contact numbers.

Revision ID: 0004_org_phones
Revises: 0003_sessions
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_org_phones"
down_revision: Union[str, None] = "0003_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "organization_phone_numbers",
        sa.Column("organization_id", sa.Uuid(), nullable=False),
        sa.Column("phone_number", sa.String(length=32), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("organization_id", "phone_number"),
    )


def downgrade() -> None:
    op.drop_table("organization_phone_numbers")
