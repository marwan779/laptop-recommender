from collections.abc import Sequence
from datetime import datetime
import uuid

from sqlalchemy import and_, desc, exists, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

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

    async def upsert_no_laptops(
        self,
        batch_id: uuid.UUID,
        *,
        store_key: str,
        trigger_type: str,
        s3_key: str | None = None,
        s3_bucket: str | None = None,
        pointers_received: list[str] | None = None,
        duration_seconds: float | None = None,
    ) -> ScrapingBatchLog:
        """Record a completed scrape batch that found zero laptops (no admin review required)."""
        existing = await self.get_by_id(batch_id)
        now = utcnow()
        pointers = list(pointers_received or [])
        if existing is None:
            log = ScrapingBatchLog(
                id=batch_id,
                store_key=store_key,
                trigger_type=trigger_type,
                status=ScrapingBatchStatus.NO_LAPTOPS,
                completed_at=now,
                duration_seconds=duration_seconds,
                items_scraped=0,
                pointers_received=pointers,
                s3_key=s3_key,
                s3_bucket=s3_bucket,
            )
            self.session.add(log)
            return log

        existing.status = ScrapingBatchStatus.NO_LAPTOPS
        existing.completed_at = now
        existing.duration_seconds = duration_seconds
        existing.items_scraped = 0
        existing.pointers_received = pointers
        existing.s3_key = s3_key
        existing.s3_bucket = s3_bucket
        existing.error_message = None
        return existing

    async def has_older_awaiting_review(
        self,
        batch_id: uuid.UUID,
        started_at: datetime,
    ) -> bool:
        """Return True if any older batch is still in AWAITING_REVIEW status."""
        stmt = select(
            exists().where(
                and_(
                    ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW,
                    ScrapingBatchLog.id != batch_id,
                    ScrapingBatchLog.started_at < started_at,
                )
            )
        )
        result = await self.session.execute(stmt)
        return bool(result.scalar())

    async def get_oldest_awaiting_review(self) -> ScrapingBatchLog | None:
        """Return the oldest batch currently in AWAITING_REVIEW status, if any."""
        stmt = (
            select(ScrapingBatchLog)
            .where(ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW)
            .order_by(ScrapingBatchLog.started_at.asc(), ScrapingBatchLog.id.asc())
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def claim_for_ingestion(
        self,
        batch_id: uuid.UUID,
        *,
        reviewed_by: str,
        review_notes: str | None = None,
    ) -> ScrapingBatchLog | None:
        """Atomically transition an AWAITING_REVIEW batch to INGESTING if no older batch awaits review."""
        older = aliased(ScrapingBatchLog)
        older_exists = exists(
            select(1).where(
                and_(
                    older.status == ScrapingBatchStatus.AWAITING_REVIEW,
                    older.id != ScrapingBatchLog.id,
                    older.started_at < ScrapingBatchLog.started_at,
                )
            )
        )
        stmt = (
            update(ScrapingBatchLog)
            .where(
                ScrapingBatchLog.id == batch_id,
                ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW,
                ~older_exists,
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

    async def revert_to_awaiting_review(
        self,
        batch_id: uuid.UUID,
        *,
        error_message: str,
    ) -> ScrapingBatchLog | None:
        """Revert an INGESTING batch back to AWAITING_REVIEW after an ingestion error."""
        existing = await self.get_by_id(batch_id)
        if existing is None:
            return None
        existing.status = ScrapingBatchStatus.AWAITING_REVIEW
        existing.completed_at = None
        existing.error_message = error_message
        return existing

    async def mark_rejected(
        self,
        batch_id: uuid.UUID,
        *,
        reviewed_by: str,
        review_notes: str | None = None,
    ) -> ScrapingBatchLog | None:
        """Atomically reject an AWAITING_REVIEW batch if no older batch awaits review."""
        now = utcnow()
        older = aliased(ScrapingBatchLog)
        older_exists = exists(
            select(1).where(
                and_(
                    older.status == ScrapingBatchStatus.AWAITING_REVIEW,
                    older.id != ScrapingBatchLog.id,
                    older.started_at < ScrapingBatchLog.started_at,
                )
            )
        )
        stmt = (
            update(ScrapingBatchLog)
            .where(
                ScrapingBatchLog.id == batch_id,
                ScrapingBatchLog.status == ScrapingBatchStatus.AWAITING_REVIEW,
                ~older_exists,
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

    async def list_recent_logs(
        self,
        limit: int = 20,
        status: str | None = None,
    ) -> Sequence[ScrapingBatchLog]:
        """Fetch scraping audit logs in descending chronological order (newest first)."""
        stmt = select(ScrapingBatchLog)
        if status:
            stmt = stmt.where(ScrapingBatchLog.status == status)
        stmt = stmt.order_by(desc(ScrapingBatchLog.started_at), desc(ScrapingBatchLog.id)).limit(limit)
        result = await self.session.execute(stmt)
        return result.scalars().all()
