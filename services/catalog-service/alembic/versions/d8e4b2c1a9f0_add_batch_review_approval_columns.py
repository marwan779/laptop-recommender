"""add_batch_review_approval_columns

Revision ID: d8e4b2c1a9f0
Revises: a4c8e1f2d9b0
Create Date: 2026-12-06 13:56:00.000000

"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d8e4b2c1a9f0"
down_revision: str | Sequence[str] | None = "a4c8e1f2d9b0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add staged S3 artifact and manual admin review columns to scraping_batch_log."""
    op.alter_column(
        "scraping_batch_log",
        "status",
        existing_type=sa.String(length=20),
        type_=sa.String(length=30),
        existing_nullable=False,
    )
    op.add_column("scraping_batch_log", sa.Column("s3_key", sa.String(length=512), nullable=True))
    op.add_column("scraping_batch_log", sa.Column("s3_bucket", sa.String(length=255), nullable=True))
    op.add_column("scraping_batch_log", sa.Column("reviewed_by", sa.String(length=255), nullable=True))
    op.add_column("scraping_batch_log", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("scraping_batch_log", sa.Column("review_notes", sa.Text(), nullable=True))
    op.create_index("ix_scraping_batch_log_status", "scraping_batch_log", ["status"])


def downgrade() -> None:
    """Remove staged S3 artifact and manual admin review columns from scraping_batch_log."""
    op.drop_index("ix_scraping_batch_log_status", table_name="scraping_batch_log")
    op.drop_column("scraping_batch_log", "review_notes")
    op.drop_column("scraping_batch_log", "reviewed_at")
    op.drop_column("scraping_batch_log", "reviewed_by")
    op.drop_column("scraping_batch_log", "s3_bucket")
    op.drop_column("scraping_batch_log", "s3_key")
    op.alter_column(
        "scraping_batch_log",
        "status",
        existing_type=sa.String(length=30),
        type_=sa.String(length=20),
        existing_nullable=False,
    )
