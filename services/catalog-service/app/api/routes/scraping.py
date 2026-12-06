"""Scraping coordination and Stage 2 review intelligence API routes.

All persistence is delegated to repositories and application services; this
module contains no SQL statements or transaction management.
"""

import logging
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.admin_auth import require_admin
from app.core.database import get_db
from app.models.scraping import ScrapingBatchStatus
from app.repositories.pointer_repository import StoreScrapingPointerRepository
from app.schemas.scraping import (
    BatchReviewRequest,
    BatchReviewResponse,
    ReviewsIngestRequest,
    ReviewsIngestResponse,
    ReviewsTriggerRequest,
    ReviewsTriggerResponse,
    ScrapeTriggerRequest,
    ScrapeTriggerResponse,
    ScrapingBatchLogResponse,
    StorePointerResponse,
)
from app.services.catalog_review_service import (
    BatchConflictError,
    BatchNotFoundError,
    CatalogReviewService,
)
from app.services.review_intelligence_service import ReviewIntelligenceService
from app.services.scraper_client import ScraperClientService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/scraping",
    tags=["Scraping Coordination"],
    dependencies=[Depends(require_admin)],
)


@router.post(
    "/trigger",
    response_model=ScrapeTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Trigger full or incremental laptop scraping job",
    description=(
        "Administrative endpoint to trigger the main laptop scraping workflow. "
        "Queries current store watermarks from PostgreSQL, prepares the incremental payload, "
        "and dispatches the job to scraper-service."
    ),
)
async def trigger_scrape_job(
    request: ScrapeTriggerRequest,
    db: AsyncSession = Depends(get_db),
) -> ScrapeTriggerResponse:
    """Queue and coordinate a laptop scrape job."""
    service = ScraperClientService()
    return await service.trigger_scrape_job(session=db, request=request)


@router.get(
    "/pointers",
    response_model=list[StorePointerResponse],
    summary="List store scraping watermarks & pointers",
    description="Returns current watermark checkpoints, latest scraped items, and intervals for all stores.",
)
async def get_store_pointers(
    db: AsyncSession = Depends(get_db),
) -> list[StorePointerResponse]:
    """Retrieve all store scraping watermarks."""
    records = await StoreScrapingPointerRepository(db).list_all_ordered()
    return [
        StorePointerResponse(
            store_key=r.store_key,
            store_name=r.store_name,
            store_domain=r.store_domain,
            latest_pointers=r.latest_pointers,
            last_scraped_at=r.last_scraped_at,
            total_active_offers=r.total_active_offers,
            scrape_interval_hours=r.scrape_interval_hours,
            is_active=r.is_active,
        )
        for r in records
    ]


@router.get(
    "/logs",
    response_model=list[ScrapingBatchLogResponse],
    summary="List scraping batch audit logs (newest first)",
    description="Returns scraping, ingestion, and price monitor batch tickets ordered descending by started_at.",
)
async def get_scraping_logs(
    limit: int = Query(default=20, ge=1, le=200),
    status_filter: str | None = Query(default=None, alias="status"),
    db: AsyncSession = Depends(get_db),
) -> list[ScrapingBatchLogResponse]:
    """Retrieve recent scraping audit logs in descending order (newest on top)."""
    return await CatalogReviewService().list_logs(db, limit=limit, status_filter=status_filter)


@router.get(
    "/batches/awaiting-review",
    response_model=list[ScrapingBatchLogResponse],
    summary="List batches awaiting manual admin review (newest first)",
    description="Returns all AWAITING_REVIEW batches with fresh presigned S3 URLs and FIFO can_review flags.",
)
async def get_awaiting_review_batches(
    limit: int = Query(default=20, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> list[ScrapingBatchLogResponse]:
    """Retrieve AWAITING_REVIEW batch tickets in descending order."""
    return await CatalogReviewService().list_logs(
        db,
        limit=limit,
        status_filter=ScrapingBatchStatus.AWAITING_REVIEW,
    )


@router.post(
    "/batches/{batch_id}/review",
    response_model=BatchReviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Submit admin review decision (REVIEWED or REJECTED) for a staged batch",
    description=(
        "Transitions the oldest AWAITING_REVIEW batch to INGESTING (spawning a background worker) "
        "when REVIEWED, or to REJECTED when discarded."
    ),
)
async def review_staged_batch(
    batch_id: uuid.UUID,
    payload: BatchReviewRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    admin_actor: str = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> BatchReviewResponse:
    """Submit admin approval or rejection for a staged catalog batch."""
    service = CatalogReviewService(cache=getattr(request.app.state, "cache", None))
    try:
        return await service.submit_review(
            db,
            batch_id=batch_id,
            decision=payload.status,
            reviewed_by=admin_actor,
            review_notes=payload.review_notes,
            background_tasks=background_tasks,
        )
    except BatchNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except BatchConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/reviews/trigger",
    response_model=ReviewsTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Dispatch Stage 2 community review scraping",
    description=(
        "Resolves unreviewed catalog laptops into physical chassis targets and enqueues a "
        "`reviews.scrape.command` through the transactional outbox. Use `force_all=true` to "
        "re-resolve the entire catalog even when `has_reviews` is already true."
    ),
)
async def trigger_reviews_scraping(
    request: ReviewsTriggerRequest,
    db: AsyncSession = Depends(get_db),
) -> ReviewsTriggerResponse:
    """Queue chassis review scraping targets for scraper-service."""
    service = ReviewIntelligenceService()
    return await service.dispatch_review_scraping(
        session=db,
        force_all=request.force_all,
        limit=request.limit,
        upload_to_s3=request.upload_to_s3,
    )


@router.post(
    "/reviews/ingest",
    response_model=ReviewsIngestResponse,
    status_code=status.HTTP_200_OK,
    summary="Ingest enriched reviews into PostgreSQL",
    description=(
        "Loads an enriched chassis reviews artifact from local disk or S3 and persists "
        "`community_nlp_score`, the 5 aspect scores, evidence counts, bilingual pros/cons, "
        "and reviewed flags into PostgreSQL."
    ),
)
async def ingest_reviews(
    request: ReviewsIngestRequest,
    db: AsyncSession = Depends(get_db),
) -> ReviewsIngestResponse:
    """Run Stage 2 review intelligence ingestion."""
    service = ReviewIntelligenceService()

    try:
        if request.from_s3:
            result = await service.ingest_from_s3(db, request.source_path)
        else:
            result = await service.ingest_from_file(db, request.source_path)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return ReviewsIngestResponse(
        status=result.status,
        chassis_processed=result.chassis_processed,
        chroma_documents_upserted=result.chroma_documents_upserted,
        sql_laptops_updated=result.sql_laptops_updated,
        duration_seconds=result.duration_seconds,
    )
