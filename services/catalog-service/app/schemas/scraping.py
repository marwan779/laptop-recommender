from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class ScrapeTriggerRequest(BaseModel):
    """Admin request to trigger a store scraping workflow."""

    store_key: str | Literal["all"] = Field(
        default="all",
        description="Target store key ('compumarts', 'elbadr', 'sigma') or 'all'",
    )
    level: int = Field(
        default=2,
        ge=1,
        le=2,
        description="Scraping depth: 1 = fast cards, 2 = full 35+ spec PDP crawl",
    )
    force_full_crawl: bool = Field(
        default=False,
        description="If True, ignores existing watermark pointers and runs a full catalog crawl",
    )
    upload_to_bucket: bool = Field(
        default=True,
        description="Whether scraper-service uploads the consolidated catalog JSON to S3",
    )
    send_email: bool = Field(
        default=False,
        description="Whether to dispatch summary email notification upon completion",
    )
    skip_icecat: bool = Field(
        default=False,
        description="Whether scraper-service skips Stage 3/4 Icecat enrichment",
    )


class ScrapeTriggerResponse(BaseModel):
    """Acknowledgment response for a triggered scrape job."""

    job_id: str
    status: str = "QUEUED"
    message: str
    stores_targeted: list[str] = Field(default_factory=list)
    pointers_used: dict[str, list[str]] = Field(default_factory=dict)


class StorePointerResponse(BaseModel):
    """Live scraping watermark and checkpoint for a store."""

    store_key: str
    store_name: str
    store_domain: str | None = None
    latest_pointers: list[str] = Field(default_factory=list)
    last_scraped_at: datetime | None = None
    total_active_offers: int = 0
    scrape_interval_hours: int = 24
    is_active: bool = True


class ReviewsTriggerRequest(BaseModel):
    """Admin request to dispatch Stage 2 community review scraping."""

    force_all: bool = Field(
        default=False,
        description=("If True, resolves all catalog laptops into chassis targets even if has_reviews is already True."),
    )
    limit: int | None = Field(
        default=None,
        ge=1,
        description="Optional cap on resolved chassis targets for incremental or smoke-test runs.",
    )
    upload_to_s3: bool = Field(
        default=True,
        description="Whether scraper-service uploads raw review JSON to S3 before emitting reviews.ready.event.",
    )


class ReviewsTriggerResponse(BaseModel):
    """Acknowledgment returned when a review scraping batch is queued."""

    job_id: str
    status: str
    chassis_targets_queued: int = 0
    laptops_matched: int = 0
    laptops_cloned: int = 0
    message: str


class ReviewsIngestRequest(BaseModel):
    """Request to ingest an enriched chassis reviews artifact into ChromaDB and PostgreSQL."""

    source_path: str | None = Field(
        default=None,
        description=(
            "Optional local file path or S3 key; defaults to data/cleaned_and_enriched_chassis_reviews_v6.json."
        ),
    )
    from_s3: bool = Field(
        default=False,
        description="If True, read source_path from S3 object storage.",
    )


class ReviewsIngestResponse(BaseModel):
    """Result summary of a review intelligence ingestion run."""

    status: str
    chassis_processed: int = 0
    chroma_documents_upserted: int = 0
    sql_laptops_updated: int = 0
    duration_seconds: float = 0.0


class ScrapingBatchLogResponse(BaseModel):
    """Admin view of a scraping/ingestion batch ticket."""

    id: str
    store_key: str
    trigger_type: str
    status: str
    started_at: str | None = None
    completed_at: str | None = None
    duration_seconds: float | None = None
    items_scraped: int = 0
    new_laptops_added: int = 0
    offers_updated: int = 0
    items_skipped: int = 0
    s3_key: str | None = None
    s3_bucket: str | None = None
    file_url: str | None = None
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    review_notes: str | None = None
    error_message: str | None = None
    can_review: bool = False


class BatchReviewRequest(BaseModel):
    """Admin review decision for an AWAITING_REVIEW catalog batch (no S3 key input)."""

    status: Literal["REVIEWED", "REJECTED"]
    review_notes: str | None = Field(default=None, max_length=2000)


class BatchReviewResponse(BaseModel):
    """Response returned after submitting an admin review decision."""

    batch_id: str
    status: str
    message: str
    reviewed_by: str
    reviewed_at: str | None = None
