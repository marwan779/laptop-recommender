from collections.abc import Sequence
import uuid

from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import utcnow
from app.models.scraping import ScrapingBatchLog, ScrapingBatchStatus
from app.repositories.base import BaseRepository


class BatchLogRepository(BaseRepository[ScrapingBatchLog]):
    """Repository handling SQL persistence for scraping batch audit logs."""

    def __init__(self, session: AsyncSession):
        super().__init__(ScrapingBatchLog, session)

    async def record_batch_log(
        self,
        batch_id: uuid.UUID,
        store_key: str,
        trigger_type: str,
        status: str,
        duration_seconds: float | None = None,
        items_scraped: int = 0,
        offers_updated: int = 0,
        error_message: str | None = None,
    ) -> ScrapingBatchLog:
        """Create and persist an audit log entry for a scraping/sync batch."""
        log = ScrapingBatchLog(
            id=batch_id,
            store_key=store_key,
            trigger_type=trigger_type,
            status=status,
            duration_seconds=duration_seconds,
            items_scraped=items_scraped,
            offers_updated=offers_updated,
            error_message=error_message,
        )
        self.session.add(log)
        return log

    async def upsert_checkpoint_completion(
        self,
        batch_id: uuid.UUID,
        *,
        store_key: str,
        trigger_type: str,
        items_scraped: int = 0,
        pointers_received: list[str] | None = None,
        duration_seconds: float | None = None,
        status: str = ScrapingBatchStatus.CHECKPOINT_OK,
    ) -> ScrapingBatchLog:
        """Record or update a checkpoint batch completion without running DB ingestion."""
        existing = await self.get_by_id(batch_id)
        now = utcnow()
        if existing is None:
            log = ScrapingBatchLog(
                id=batch_id,
                store_key=store_key,
                trigger_type=trigger_type,
                status=status,
                completed_at=now,
                duration_seconds=duration_seconds,
                items_scraped=items_scraped,
                pointers_received=list(pointers_received or []),
            )
            self.session.add(log)
            return log

        existing.status = status
        existing.completed_at = now
        existing.duration_seconds = duration_seconds
        existing.items_scraped = items_scraped
        existing.pointers_received = list(pointers_received or [])
        return existing

    async def upsert_awaiting_review(
        self,
        batch_id: uuid.UUID,
        *,
        store_key: str,
        trigger_type: str,
        s3_key: str,
        s3_bucket: str | None = None,
        items_scraped: int = 0,
        pointers_received: list[str] | None = None,
        duration_seconds: float | None = None,
    ) -> ScrapingBatchLog:
        """Stage a completed scrape batch as AWAITING_REVIEW with its S3 artifact location."""
        existing = await self.get_by_id(batch_id)
        pointers = list(pointers_received or [])
        if existing is None:
            log = ScrapingBatchLog(
                id=batch_id,
                store_key=store_key,
                trigger_type=trigger_type,
                status=ScrapingBatchStatus.AWAITING_REVIEW,
                duration_seconds=duration_seconds,
                items_scraped=items_scraped,
                pointers_received=pointers,
                s3_key=s3_key,
                s3_bucket=s3_bucket,
            )
            self.session.add(log)
            return log

        existing.status = ScrapingBatchStatus.AWAITING_REVIEW
        existing.duration_seconds = duration_seconds
        existing.items_scraped = items_scraped
        existing.pointers_received = pointers
        existing.s3_key = s3_key
        existing.s3_bucket = s3_bucket
        existing.error_message = None
        return existing

    async def claim_for_ingestion(
        self,
        batch_id: uuid.UUID,
        *,
        reviewed_by: str,
        review_notes: str | None = None,
    ) -> ScrapingBatchLog | None:
        """Atomically transition an AWAITING_REVIEW batch to INGESTING."""
        stmt = (
            update(ScrapingBatchLog)
            .where(
                ScrapingBatchLog.id == batch_id,
                ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW,
            )
            .values(
                status=ScrapingBatchStatus.INGESTING,
                reviewed_by=reviewed_by,
                reviewed_at=utcnow(),
                review_notes=review_notes,
            )
            .returning(ScrapingBatchLog)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def mark_ingestion_completed(
        self,
        batch_id: uuid.UUID,
        *,
        status: str,
        new_laptops_added: int = 0,
        offers_updated: int = 0,
        items_skipped: int = 0,
        error_message: str | None = None,
    ) -> ScrapingBatchLog | None:
        """Finalize an INGESTING batch with its ingestion counts and terminal status."""
        existing = await self.get_by_id(batch_id)
        if existing is None:
            return None
        existing.status = status
        existing.completed_at = utcnow()
        existing.new_laptops_added = new_laptops_added
        existing.offers_updated = offers_updated
        existing.items_skipped = items_skipped
        existing.error_message = error_message
        return existing

    async def mark_rejected(
        self,
        batch_id: uuid.UUID,
        *,
        reviewed_by: str,
        review_notes: str | None = None,
    ) -> ScrapingBatchLog | None:
        """Atomically reject an AWAITING_REVIEW batch without modifying live catalog data."""
        now = utcnow()
        stmt = (
            update(ScrapingBatchLog)
            .where(
                ScrapingBatchLog.id == batch_id,
                ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW,
            )
            .values(
                status=ScrapingBatchStatus.REJECTED,
                reviewed_by=reviewed_by,
                reviewed_at=now,
                review_notes=review_notes,
                completed_at=now,
            )
            .returning(ScrapingBatchLog)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_by_status(self, status: str, limit: int = 20) -> Sequence[ScrapingBatchLog]:
        """Fetch scraping audit logs matching status, newest first."""
        stmt = (
            select(ScrapingBatchLog)
            .where(ScrapingBatchLog.status == status)
            .order_by(desc(ScrapingBatchLog.started_at))
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        return result.scalars().all()

    async def list_by_ids(self, batch_ids: Sequence[uuid.UUID]) -> Sequence[ScrapingBatchLog]:
        """Fetch batch logs matching the provided UUIDs."""
        ids = list(batch_ids)
        if not ids:
            return []
        stmt = select(ScrapingBatchLog).where(ScrapingBatchLog.id.in_(ids))
        result = await self.session.execute(stmt)
        return result.scalars().all()

    async def list_recent_logs(self, limit: int = 20) -> Sequence[ScrapingBatchLog]:
        """Fetch the most recent scraping audit logs, newest first."""
        stmt = select(ScrapingBatchLog).order_by(desc(ScrapingBatchLog.started_at)).limit(limit)
        result = await self.session.execute(stmt)
        return result.scalars().all()
