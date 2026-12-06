"""Unit tests for ScrapingBatchLog status lifecycle and BatchLogRepository."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock
import uuid

import pytest

from app.models.scraping import ScrapingBatchLog, ScrapingBatchStatus
from app.repositories.batch_log_repository import BatchLogRepository


@pytest.mark.asyncio
async def test_upsert_awaiting_review_creates_staged_log():
    result = MagicMock()
    result.scalar_one_or_none.return_value = None
    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    session.add = MagicMock()
    repo = BatchLogRepository(session)
    batch_id = uuid.uuid4()

    log = await repo.upsert_awaiting_review(
        batch_id,
        store_key="compumarts",
        trigger_type="ADMIN",
        s3_key="catalog/batch_123.json",
        s3_bucket="lappick-bucket",
        items_scraped=42,
        pointers_received=["ASUS TUF A16"],
        duration_seconds=12.5,
    )

    assert log.status == ScrapingBatchStatus.AWAITING_REVIEW
    assert log.s3_key == "catalog/batch_123.json"
    assert log.s3_bucket == "lappick-bucket"
    assert log.items_scraped == 42
    assert log.completed_at is None
    session.add.assert_called_once_with(log)


@pytest.mark.asyncio
async def test_claim_for_ingestion_returns_claimed_row_or_none():
    batch_id = uuid.uuid4()
    claimed_row = ScrapingBatchLog(
        id=batch_id,
        store_key="all",
        status=ScrapingBatchStatus.INGESTING,
        s3_key="catalog/batch_123.json",
        reviewed_by="admin@lappick.com",
    )
    result = MagicMock()
    result.scalar_one_or_none.return_value = claimed_row

    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    repo = BatchLogRepository(session)

    got = await repo.claim_for_ingestion(batch_id, reviewed_by="admin@lappick.com", review_notes="Looks good")
    assert got is claimed_row
    session.execute.assert_awaited_once()


@pytest.mark.asyncio
async def test_mark_rejected_executes_atomic_update():
    batch_id = uuid.uuid4()
    rejected_row = ScrapingBatchLog(
        id=batch_id,
        store_key="all",
        status=ScrapingBatchStatus.REJECTED,
        reviewed_by="admin@lappick.com",
        review_notes="Bad prices",
    )
    result = MagicMock()
    result.scalar_one_or_none.return_value = rejected_row

    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    repo = BatchLogRepository(session)

    got = await repo.mark_rejected(batch_id, reviewed_by="admin@lappick.com", review_notes="Bad prices")
    assert got is rejected_row
    session.execute.assert_awaited_once()


@pytest.mark.asyncio
async def test_mark_ingestion_completed_updates_counts_and_timestamp():
    batch_id = uuid.uuid4()
    existing = ScrapingBatchLog(id=batch_id, store_key="all", status=ScrapingBatchStatus.INGESTING)
    result = MagicMock()
    result.scalar_one_or_none.return_value = existing
    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    repo = BatchLogRepository(session)

    got = await repo.mark_ingestion_completed(
        batch_id,
        status=ScrapingBatchStatus.SUCCESS,
        new_laptops_added=10,
        offers_updated=30,
        items_skipped=2,
    )

    assert got is existing
    assert existing.status == ScrapingBatchStatus.SUCCESS
    assert existing.new_laptops_added == 10
    assert existing.offers_updated == 30
    assert existing.items_skipped == 2
    assert existing.completed_at is not None


@pytest.mark.asyncio
async def test_upsert_no_laptops_records_terminal_status():
    result = MagicMock()
    result.scalar_one_or_none.return_value = None
    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    session.add = MagicMock()
    repo = BatchLogRepository(session)
    batch_id = uuid.uuid4()

    log = await repo.upsert_no_laptops(
        batch_id,
        store_key="catalog_ingestion",
        trigger_type="CATALOG_READY_EVENT",
        s3_key="catalog/empty.json",
        s3_bucket="lappick-bucket",
        duration_seconds=3.2,
    )

    assert log.status == ScrapingBatchStatus.NO_LAPTOPS
    assert log.items_scraped == 0
    assert log.completed_at is not None
    session.add.assert_called_once_with(log)


@pytest.mark.asyncio
async def test_has_older_awaiting_review_returns_bool():
    result = MagicMock()
    result.scalar.return_value = True
    session = MagicMock()
    session.execute = AsyncMock(return_value=result)
    repo = BatchLogRepository(session)

    assert await repo.has_older_awaiting_review(uuid.uuid4(), datetime.now(UTC)) is True
    session.execute.assert_awaited_once()
