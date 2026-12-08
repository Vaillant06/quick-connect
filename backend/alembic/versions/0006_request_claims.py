"""Record organization claim ownership and timestamp.

Revision ID: 0006_claims
Revises: 0005_requests
Create Date: 2026-12-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_claims"
down_revision: Union[str, None] = "0005_requests"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("assistance_requests", sa.Column("claim_actor_account_id", sa.Uuid(), nullable=True))
    op.add_column("assistance_requests", sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        "fk_assistance_requests_claim_actor",
        "assistance_requests",
        "user_accounts",
        ["claim_actor_account_id"],
        ["id"],
    )
    op.drop_constraint(
        "ck_assistance_requests_source_owner", "assistance_requests", type_="check"
    )
    op.create_check_constraint(
        "ck_assistance_requests_source_owner",
        "assistance_requests",
        "(source = 'public' AND claim_state = 'available' AND organization_id IS NULL "
        "AND claim_actor_account_id IS NULL AND claimed_at IS NULL) OR "
        "(source = 'public' AND claim_state = 'claimed' AND organization_id IS NOT NULL "
        "AND claim_actor_account_id IS NOT NULL AND claimed_at IS NOT NULL) OR "
        "(source = 'phone' AND organization_id IS NOT NULL AND claim_state = 'claimed')",
    )


def downgrade() -> None:
    connection = op.get_bind()
    claimed_count = connection.scalar(
        sa.text(
            "SELECT count(*) FROM assistance_requests "
            "WHERE source = 'public' AND claim_state = 'claimed'"
        )
    )
    if claimed_count:
        raise RuntimeError("Cannot downgrade while public requests have been claimed")

    op.drop_constraint("ck_assistance_requests_source_owner", "assistance_requests", type_="check")
    op.create_check_constraint(
        "ck_assistance_requests_source_owner",
        "assistance_requests",
        "(source = 'public' AND organization_id IS NULL AND claim_state = 'available') OR "
        "(source = 'phone' AND organization_id IS NOT NULL AND claim_state = 'claimed')",
    )
    op.drop_constraint(
        "fk_assistance_requests_claim_actor", "assistance_requests", type_="foreignkey"
    )
    op.drop_column("assistance_requests", "claimed_at")
    op.drop_column("assistance_requests", "claim_actor_account_id")
