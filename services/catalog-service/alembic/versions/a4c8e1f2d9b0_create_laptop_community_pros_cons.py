"""create_laptop_community_pros_cons

Revision ID: a4c8e1f2d9b0
Revises: f3b9c2d7a8e4
Create Date: 2026-12-02 09:20:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "a4c8e1f2d9b0"
down_revision: Union[str, Sequence[str], None] = "c9f4a1d7b2e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create the laptop_community_pros_cons table."""
    op.create_table(
        "laptop_community_pros_cons",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "laptop_configuration_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(
                "laptop_configuration.id",
                name="fk_laptop_community_pros_cons_config_id",
                ondelete="CASCADE",
            ),
            nullable=False,
        ),
        sa.Column("point_type", sa.String(length=10), nullable=False),
        sa.Column("text_en", sa.Text(), nullable=False),
        sa.Column("text_ar", sa.Text(), nullable=False),
        sa.Column("source_suggestion_id", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_suggestion_id", name="uq_laptop_community_pros_cons_suggestion_id"),
    )
    op.create_index(
        "ix_laptop_community_pros_cons_laptop_configuration_id",
        "laptop_community_pros_cons",
        ["laptop_configuration_id"],
    )
    op.create_index(
        "ix_laptop_community_pros_cons_source_suggestion_id",
        "laptop_community_pros_cons",
        ["source_suggestion_id"],
    )


def downgrade() -> None:
    """Drop the laptop_community_pros_cons table."""
    op.drop_index("ix_laptop_community_pros_cons_source_suggestion_id", table_name="laptop_community_pros_cons")
    op.drop_index("ix_laptop_community_pros_cons_laptop_configuration_id", table_name="laptop_community_pros_cons")
    op.drop_table("laptop_community_pros_cons")
