"""Add origin coordinates to volunteer profiles.

Revision ID: 0014_volunteer_coordinates
Revises: 0013_password_reset_tokens
Create Date: 2026-12-16
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0014_volunteer_coordinates"
down_revision: Union[str, None] = "0013_password_reset_tokens"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("volunteer_profiles", sa.Column("latitude", sa.Float(), nullable=True))
    op.add_column("volunteer_profiles", sa.Column("longitude", sa.Float(), nullable=True))
    op.create_check_constraint(
        "ck_volunteer_profiles_coordinate_pair",
        "volunteer_profiles",
        "(latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_volunteer_profiles_coordinate_pair", "volunteer_profiles", type_="check"
    )
    op.drop_column("volunteer_profiles", "longitude")
    op.drop_column("volunteer_profiles", "latitude")
