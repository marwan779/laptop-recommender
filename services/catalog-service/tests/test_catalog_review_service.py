"""Unit tests for CatalogReviewService, FIFO validation, background worker, and scraping review routes."""

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

from fastapi import BackgroundTasks, FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.dependencies.admin_auth import require_admin
from app.api.routes.scraping import router as scraping_router
from app.core.database import get_db
from app.models.outbox import OutboxMessage
from app.models.scraping import ScrapingBatchLog, ScrapingBatchStatus
from app.services.catalog_ingestion_service import IngestionResult
from app.services.catalog_review_service import (
    BatchConflictError,
    BatchNotFoundError,
    CatalogReviewService,
)


def _fake_session_cm(session):
    class _CM:
        async def __aenter__(self):
            return session

        async def __aexit__(self, exc_type, exc_val, exc_tb):
            return False

    return _CM()


@pytest.mark.asyncio
async def test_list_logs_returns_newest_first_with_can_review_only_on_oldest():
    older_id = uuid.uuid4()
    newer_id = uuid.uuid4()
    now = datetime.now(UTC)

    newer = ScrapingBatchLog(
        id=newer_id,
        store_key="all",
        trigger_type="CATALOG_READY_EVENT",
        status=ScrapingBatchStatus.AWAITING_REVIEW,
        started_at=now,
        s3_key="catalog/newer.json",
        s3_bucket="lappick-bucket",
        items_scraped=50,
    )
    older = ScrapingBatchLog(
        id=older_id,
        store_key="all",
        trigger_type="CATALOG_READY_EVENT",
        status=ScrapingBatchStatus.AWAITING_REVIEW,
        started_at=now - timedelta(hours=1),
        s3_key="catalog/older.json",
        s3_bucket="lappick-bucket",
        items_scraped=40,
    )

    mock_storage = MagicMock()
    mock_storage.generate_presigned_url.side_effect = lambda key, expires_in=86400: f"https://s3/{key}"
    service = CatalogReviewService(storage_service=mock_storage)

    session = MagicMock()
    with (
        patch(
            "app.services.catalog_review_service.BatchLogRepository.list_recent_logs",
            new=AsyncMock(return_value=[newer, older]),
        ),
        patch(
            "app.services.catalog_review_service.BatchLogRepository.get_oldest_awaiting_review",
            new=AsyncMock(return_value=older),
        ),
    ):
        items = await service.list_logs(session, limit=20)

    assert [item.id for item in items] == [str(newer_id), str(older_id)]
    assert items[0].can_review is False
    assert items[1].can_review is True
    assert items[0].file_url == "https://s3/catalog/newer.json"


@pytest.mark.asyncio
async def test_submit_review_blocks_when_older_awaiting_review_exists():
    older_id = uuid.uuid4()
    newer_id = uuid.uuid4()
    now = datetime.now(UTC)
    newer = ScrapingBatchLog(
        id=newer_id,
        store_key="all",
        status=ScrapingBatchStatus.AWAITING_REVIEW,
        started_at=now,
        s3_key="catalog/newer.json",
    )
    older = ScrapingBatchLog(
        id=older_id,
        store_key="all",
        status=ScrapingBatchStatus.AWAITING_REVIEW,
        started_at=now - timedelta(hours=1),
        s3_key="catalog/older.json",
    )
    service = CatalogReviewService()
    session = AsyncMock()

    with (
        patch("app.services.catalog_review_service.BatchLogRepository.get_by_id", new=AsyncMock(return_value=newer)),
        patch(
            "app.services.catalog_review_service.BatchLogRepository.get_oldest_awaiting_review",
            new=AsyncMock(return_value=older),
        ),
    ):
        with pytest.raises(BatchConflictError, match=str(older_id)):
            await service.submit_review(
                session,
                batch_id=newer_id,
                decision="REVIEWED",
                reviewed_by="admin@lappick.com",
            )


@pytest.mark.asyncio
async def test_submit_review_reviewed_claims_and_schedules_worker():
    batch_id = uuid.uuid4()
    batch = ScrapingBatchLog(
        id=batch_id,
        store_key="all",
        status=ScrapingBatchStatus.AWAITING_REVIEW,
        started_at=datetime.now(UTC),
        s3_key="catalog/batch.json",
    )
    claimed = ScrapingBatchLog(
        id=batch_id,
        store_key="all",
        status=ScrapingBatchStatus.INGESTING,
        s3_key="catalog/batch.json",
        reviewed_by="admin@lappick.com",
        reviewed_at=datetime.now(UTC),
    )
    service = CatalogReviewService()
    session = AsyncMock()
    bg = BackgroundTasks()

    with (
        patch("app.services.catalog_review_service.BatchLogRepository.get_by_id", new=AsyncMock(return_value=batch)),
        patch(
            "app.services.catalog_review_service.BatchLogRepository.get_oldest_awaiting_review",
            new=AsyncMock(return_value=batch),
        ),
        patch(
            "app.services.catalog_review_service.BatchLogRepository.claim_for_ingestion",
            new=AsyncMock(return_value=claimed),
        ),
    ):
        resp = await service.submit_review(
            session,
            batch_id=batch_id,
            decision="REVIEWED",
            reviewed_by="admin@lappick.com",
            review_notes="Audited",
            background_tasks=bg,
        )

    assert resp.status == ScrapingBatchStatus.INGESTING
    assert resp.reviewed_by == "admin@lappick.com"
    session.commit.assert_awaited_once()
    assert len(bg.tasks) == 1


@pytest.mark.asyncio
async def test_run_ingestion_worker_failure_reverts_to_awaiting_review_and_queues_slack():
    batch_id = uuid.uuid4()
    added_objs: list[object] = []

    def _make_session():
        s = MagicMock()
        s.begin.return_value = _fake_session_cm(s)
        s.add = MagicMock(side_effect=added_objs.append)
        return _fake_session_cm(s)

    mock_ingestion = AsyncMock()
    mock_ingestion.ingest_from_s3.return_value = IngestionResult(
        batch_id=batch_id,
        status="FAILED",
        source="s3://bucket/catalog/bad.json",
        duration_seconds=1.0,
        total_laptops=0,
        new_laptops=0,
        updated_laptops=0,
        offers_created=0,
        offers_updated=0,
        metrics_created=0,
        metrics_updated=0,
        metrics_summary={},
        error_message="Malformed JSON at line 42",
    )

    service = CatalogReviewService(session_factory=_make_session, ingestion_service=mock_ingestion)
    with patch(
        "app.services.catalog_review_service.BatchLogRepository.revert_to_awaiting_review", new=AsyncMock()
    ) as mock_revert:
        await service.run_ingestion_worker(batch_id=batch_id, s3_key="catalog/bad.json")

    mock_revert.assert_awaited_once_with(batch_id, error_message="Malformed JSON at line 42")
    outbox_msgs = [obj for obj in added_objs if isinstance(obj, OutboxMessage)]
    assert len(outbox_msgs) == 1
    assert outbox_msgs[0].routing_key == "notification.slack.send"
    assert "Reverted to Awaiting Review" in outbox_msgs[0].payload_json
    assert "Malformed JSON at line 42" in outbox_msgs[0].payload_json


def test_scraping_review_routes_handle_not_found_and_conflict():
    app = FastAPI()
    app.include_router(scraping_router)
    app.dependency_overrides[require_admin] = lambda: "admin@lappick.com"
    app.dependency_overrides[get_db] = lambda: AsyncMock()

    client = TestClient(app)
    batch_id = uuid.uuid4()

    with patch("app.api.routes.scraping.CatalogReviewService.submit_review", side_effect=BatchNotFoundError("Missing")):
        res = client.post(f"/scraping/batches/{batch_id}/review", json={"status": "REVIEWED"})
    assert res.status_code == 404

    with patch(
        "app.api.routes.scraping.CatalogReviewService.submit_review", side_effect=BatchConflictError("Older pending")
    ):
        res = client.post(f"/scraping/batches/{batch_id}/review", json={"status": "REJECTED"})
    assert res.status_code == 409
