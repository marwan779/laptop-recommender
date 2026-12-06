"""Application service for manual admin review & approval of staged catalog batches."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import logging
from typing import Any
import uuid

from fastapi import BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.cache import ICacheProvider
from app.common.storage import IObjectStorageService, get_storage_service
from app.core.database import AsyncSessionLocal
from app.models.scraping import ScrapingBatchLog, ScrapingBatchStatus
from app.repositories.batch_log_repository import BatchLogRepository
from app.repositories.outbox_repository import OutboxRepository
from app.schemas.events import EventType, NotificationSlackEvent
from app.schemas.scraping import BatchReviewResponse, ScrapingBatchLogResponse
from app.services.catalog_ingestion_service import CatalogIngestionService

logger = logging.getLogger("catalog.services.review")


class BatchNotFoundError(Exception):
    """Raised when a requested batch_id does not exist."""


class BatchConflictError(Exception):
    """Raised when a batch cannot be reviewed due to status or FIFO ordering rules."""


class CatalogReviewService:
    """Orchestrates batch ticket listing, FIFO validation, approval/rejection, and background ingestion."""

    def __init__(
        self,
        *,
        session_factory: Callable[[], AsyncSession] | None = None,
        ingestion_service: CatalogIngestionService | None = None,
        storage_service: IObjectStorageService | None = None,
        cache: ICacheProvider | None = None,
    ) -> None:
        self._session_factory = session_factory or AsyncSessionLocal
        self.ingestion_service = ingestion_service or CatalogIngestionService()
        self.storage_service = storage_service
        self.cache = cache

    def _presign_url(self, s3_key: str | None) -> str | None:
        if not s3_key:
            return None
        try:
            storage = self.storage_service or get_storage_service()
            return storage.generate_presigned_url(s3_key, expires_in=86400)
        except Exception as exc:
            logger.warning("Could not generate presigned URL for '%s': %s", s3_key, exc)
            return None

    async def _invalidate_catalog_caches(self) -> None:
        if not self.cache:
            return
        for prefix in ("catalog:browse", "catalog:laptop", "catalog:recommendation", "catalog:price_history"):
            try:
                await self.cache.clear_prefix(prefix)
            except Exception as exc:
                logger.warning("Failed to invalidate cache prefix '%s': %s", prefix, exc)

    def _to_response(
        self,
        log: ScrapingBatchLog,
        *,
        oldest_awaiting_id: uuid.UUID | None,
    ) -> ScrapingBatchLogResponse:
        can_review = (
            log.status == ScrapingBatchStatus.AWAITING_REVIEW
            and oldest_awaiting_id is not None
            and log.id == oldest_awaiting_id
        )
        file_url = self._presign_url(log.s3_key) if log.status == ScrapingBatchStatus.AWAITING_REVIEW else None
        return ScrapingBatchLogResponse(
            id=str(log.id),
            store_key=log.store_key,
            trigger_type=log.trigger_type,
            status=log.status,
            started_at=log.started_at.isoformat() if log.started_at else None,
            completed_at=log.completed_at.isoformat() if log.completed_at else None,
            duration_seconds=float(log.duration_seconds) if log.duration_seconds is not None else None,
            items_scraped=log.items_scraped or 0,
            new_laptops_added=log.new_laptops_added or 0,
            offers_updated=log.offers_updated or 0,
            items_skipped=log.items_skipped or 0,
            s3_key=log.s3_key,
            s3_bucket=log.s3_bucket,
            file_url=file_url,
            reviewed_by=log.reviewed_by,
            reviewed_at=log.reviewed_at.isoformat() if log.reviewed_at else None,
            review_notes=log.review_notes,
            error_message=log.error_message,
            can_review=can_review,
        )

    async def list_logs(
        self,
        session: AsyncSession,
        *,
        limit: int = 20,
        status_filter: str | None = None,
    ) -> list[ScrapingBatchLogResponse]:
        """Return scraping/ingestion batch tickets in descending chronological order (newest first)."""
        repo = BatchLogRepository(session)
        logs = await repo.list_recent_logs(limit=limit, status=status_filter)
        oldest_awaiting = await repo.get_oldest_awaiting_review()
        oldest_id = oldest_awaiting.id if oldest_awaiting is not None else None
        return [self._to_response(log, oldest_awaiting_id=oldest_id) for log in logs]

    async def submit_review(
        self,
        session: AsyncSession,
        *,
        batch_id: uuid.UUID,
        decision: str,
        reviewed_by: str,
        review_notes: str | None = None,
        background_tasks: BackgroundTasks | None = None,
    ) -> BatchReviewResponse:
        """Validate FIFO rules, record admin review decision, and spawn ingestion worker if approved."""
        repo = BatchLogRepository(session)
        batch = await repo.get_by_id(batch_id)
        if batch is None:
            raise BatchNotFoundError(f"Batch '{batch_id}' not found.")

        if batch.status != ScrapingBatchStatus.AWAITING_REVIEW:
            raise BatchConflictError(
                f"Batch '{batch_id}' cannot be reviewed because its current status is '{batch.status}'."
            )

        oldest_awaiting = await repo.get_oldest_awaiting_review()
        if oldest_awaiting is not None and oldest_awaiting.id != batch_id:
            raise BatchConflictError(
                f"Cannot review batch '{batch_id}' while an older batch '{oldest_awaiting.id}' "
                "is still in AWAITING_REVIEW status."
            )

        if decision == "REJECTED":
            rejected = await repo.mark_rejected(
                batch_id,
                reviewed_by=reviewed_by,
                review_notes=review_notes,
            )
            if rejected is None:
                raise BatchConflictError(
                    f"Batch '{batch_id}' could not be rejected because its status changed or an older batch awaits review."
                )
            await session.commit()
            return BatchReviewResponse(
                batch_id=str(batch_id),
                status=rejected.status,
                message="Batch rejected; live catalog was not modified.",
                reviewed_by=reviewed_by,
                reviewed_at=rejected.reviewed_at.isoformat() if rejected.reviewed_at else None,
            )

        if not batch.s3_key:
            raise BatchConflictError(f"Batch '{batch_id}' has no staged s3_key to ingest.")

        claimed = await repo.claim_for_ingestion(
            batch_id,
            reviewed_by=reviewed_by,
            review_notes=review_notes,
        )
        if claimed is None:
            raise BatchConflictError(
                f"Batch '{batch_id}' could not be claimed for ingestion because its status changed or an older batch awaits review."
            )

        s3_key = claimed.s3_key or batch.s3_key
        await session.commit()

        if background_tasks is not None:
            background_tasks.add_task(self.run_ingestion_worker, batch_id=batch_id, s3_key=s3_key)
        else:
            asyncio.create_task(self.run_ingestion_worker(batch_id=batch_id, s3_key=s3_key))

        return BatchReviewResponse(
            batch_id=str(batch_id),
            status=ScrapingBatchStatus.INGESTING,
            message="Batch approved; background ingestion worker started.",
            reviewed_by=reviewed_by,
            reviewed_at=claimed.reviewed_at.isoformat() if claimed.reviewed_at else None,
        )

    async def run_ingestion_worker(self, *, batch_id: uuid.UUID, s3_key: str) -> None:
        """Background worker executing S3 ingestion, cache eviction, and error revert + Slack alert."""
        try:
            async with self._session_factory() as session:
                async with session.begin():
                    result = await self.ingestion_service.ingest_from_s3(
                        session=session,
                        s3_key=s3_key,
                        trigger_type="MANUAL_REVIEW",
                        batch_id=batch_id,
                    )
                    if result.status not in (ScrapingBatchStatus.SUCCESS, ScrapingBatchStatus.PARTIAL):
                        raise RuntimeError(result.error_message or f"Ingestion returned status '{result.status}'.")

                    await BatchLogRepository(session).mark_ingestion_completed(
                        batch_id,
                        status=result.status,
                        new_laptops_added=result.new_laptops,
                        offers_updated=result.offers_updated,
                        items_skipped=max(0, result.total_laptops - result.new_laptops - result.updated_laptops),
                    )
            await self._invalidate_catalog_caches()
            logger.info("Manual review ingestion completed for batch [%s] (s3_key=%s).", batch_id, s3_key)
        except Exception as exc:
            logger.error("Manual review ingestion failed for batch [%s]: %s", batch_id, exc, exc_info=True)
            await self._revert_and_notify_failure(batch_id=batch_id, s3_key=s3_key, error_message=str(exc))

    async def _revert_and_notify_failure(
        self,
        *,
        batch_id: uuid.UUID,
        s3_key: str,
        error_message: str,
    ) -> None:
        """Revert batch to AWAITING_REVIEW and queue a Slack failure notification via Outbox."""
        try:
            async with self._session_factory() as err_session:
                async with err_session.begin():
                    await BatchLogRepository(err_session).revert_to_awaiting_review(
                        batch_id,
                        error_message=error_message,
                    )
                    slack_payload: dict[str, Any] = {
                        "title": "Catalog Ingestion Failed - Reverted to Awaiting Review",
                        "message": (
                            f"Ingestion for batch `{batch_id}` failed after admin approval and was reverted to "
                            "`AWAITING_REVIEW`. Fix the S3 JSON file and re-submit `REVIEWED`.\n"
                            f"*Error:* {error_message}"
                        ),
                        "severity": "error",
                        "fields": {
                            "Batch ID": str(batch_id),
                            "S3 Key": s3_key,
                            "Status": ScrapingBatchStatus.AWAITING_REVIEW,
                        },
                    }
                    envelope = NotificationSlackEvent(
                        correlation_id=str(batch_id),
                        payload=slack_payload,
                    )
                    await OutboxRepository(err_session).insert_outbox_event(
                        event_type=EventType.NOTIFICATION_SLACK_SEND,
                        routing_key=EventType.NOTIFICATION_SLACK_SEND,
                        payload=envelope,
                        correlation_id=str(batch_id),
                    )
        except Exception as revert_exc:
            logger.error("Failed to revert batch [%s] to AWAITING_REVIEW: %s", batch_id, revert_exc, exc_info=True)
