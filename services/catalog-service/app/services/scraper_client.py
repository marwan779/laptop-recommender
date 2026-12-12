import logging
import uuid
import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.scraping import StoreScrapingPointer
from app.repositories.batch_log_repository import BatchLogRepository
from app.repositories.outbox_repository import OutboxRepository
from app.repositories.pointer_repository import StoreScrapingPointerRepository
from app.schemas.events import EventType, ScrapeCatalogCommand, ScrapeCatalogPayload
from app.schemas.scraping import ScrapeTriggerRequest, ScrapeTriggerResponse

logger = logging.getLogger(__name__)


class ScraperClientService:
    """Client service coordinating scrape job dispatching and watermark injection."""

    def __init__(self, scraper_url: str | None = None, api_key: str | None = None) -> None:
        self.scraper_url = (scraper_url or settings.scraper_service_url).rstrip("/")
        self.api_key = (settings.scraper_api_key if api_key is None else api_key).strip()

    def _build_headers(self) -> dict[str, str]:
        """Return the inter-service auth header, omitting it when no key is set."""
        if self.api_key:
            return {"X-API-Key": self.api_key}
        return {}

    async def get_active_store_pointers(
        self,
        session: AsyncSession,
        store_key: str | None = None,
    ) -> list[StoreScrapingPointer]:
        """Fetch active scraping pointers for one or all stores."""
        repo = StoreScrapingPointerRepository(session)
        pointers = await repo.list_active(store_key)
        return list(pointers)

    async def trigger_scrape_job(
        self,
        session: AsyncSession,
        request: ScrapeTriggerRequest,
        client: httpx.AsyncClient | None = None,
        dispatch_mode: str = "http",
        dry_run: bool = False,
    ) -> ScrapeTriggerResponse:
        """Coordinate and trigger a scraping ingestion job on scraper-service.

        ``dispatch_mode="http"`` preserves the legacy synchronous HTTP trigger
        (and is used whenever a custom ``httpx`` client is supplied).  Modes
        ``"outbox"``/``"rabbitmq"`` stage the command in the transactional
        outbox and return immediately without any outbound HTTP request.
        ``dry_run=True`` always uses the outbox path so no HTTP call is fired.
        """
        if dry_run:
            dispatch_mode = "outbox"

        pointers = await self.get_active_store_pointers(session, request.store_key)

        targets: list[str] = []
        pointers_map: dict[str, list[str]] = {}

        if request.store_key == "all":
            targets = [p.store_key for p in pointers] if pointers else ["compumarts", "elbadr", "sigma"]
        else:
            targets = [request.store_key.lower().strip()]

        for p in pointers:
            if not request.force_full_crawl and p.latest_pointers:
                pointers_map[p.store_key] = p.latest_pointers

        job_id = str(uuid.uuid4())

        # Collect all watermark pointers into until_model if available
        until_models: list[str] = []
        for ptr_list in pointers_map.values():
            until_models.extend(ptr_list)

        # Log audit record in ScrapingBatchLog for tracking
        batch_repo = BatchLogRepository(session)
        batch_log = await batch_repo.record_batch_log(
            batch_id=uuid.UUID(job_id),
            store_key=targets[0] if len(targets) == 1 else "multi-store",
            trigger_type="ADMIN_TRIGGER" if request.force_full_crawl else "CRON",
            status="QUEUED",
        )
        batch_log.pointers_sent = until_models

        # Atomic Transactional Outbox insertion
        outbox_repo = OutboxRepository(session)
        command = ScrapeCatalogCommand(
            correlation_id=job_id,
            payload=ScrapeCatalogPayload(
                batch_id=job_id,
                targets=targets,
                level=request.level,
                until_models=until_models if until_models else None,
                force_full_crawl=request.force_full_crawl,
                upload_to_bucket=request.upload_to_bucket,
                send_email=request.send_email,
                skip_icecat=request.skip_icecat,
            ),
        )
        await outbox_repo.insert_outbox_event(
            event_type=EventType.CATALOG_SCRAPE_COMMAND,
            routing_key=EventType.CATALOG_SCRAPE_COMMAND,
            payload=command,
            correlation_id=job_id,
            message_id=uuid.UUID(job_id),
        )
        await session.flush()

        # Outbox-only path: stage the command and let the relay/consumer chain
        # invoke scraper-service. No outbound HTTP request is fired here.
        if dispatch_mode in ("outbox", "rabbitmq"):
            logger.info(
                "Staged scrape job [%s] in transactional outbox for stores=%s (force_full=%s)",
                job_id,
                targets,
                request.force_full_crawl,
            )
            return ScrapeTriggerResponse(
                job_id=job_id,
                status=batch_log.status,
                message=f"Scrape job staged in outbox for {targets}; relay will dispatch it.",
                stores_targeted=targets,
                pointers_used=pointers_map,
            )

        # Build payload adhering to scraper-service ScrapeRequest DTO
        scrape_payload = {
            "target_type": "store",
            "targets": targets,
            "level": request.level,
            "until_model": until_models if until_models else None,
            "send_email": request.send_email,
            "upload_to_bucket": request.upload_to_bucket,
            "skip_icecat": request.skip_icecat,
        }

        # Dispatch non-blocking request to scraper-service
        endpoint = f"{self.scraper_url}/api/v1/scrape"
        logger.info(
            "Dispatching scrape job [%s] to %s for stores=%s (force_full=%s)",
            job_id,
            endpoint,
            targets,
            request.force_full_crawl,
        )

        try:
            headers = self._build_headers()
            if client:
                resp = await client.post(endpoint, json=scrape_payload, timeout=10.0, headers=headers)
            else:
                async with httpx.AsyncClient(timeout=10.0) as http_client:
                    resp = await http_client.post(endpoint, json=scrape_payload, headers=headers)

            if resp.status_code in (200, 202):
                batch_log.status = "DISPATCHED"
                await session.flush()
                message = f"Scrape job successfully queued on scraper-service for {targets}."
            elif resp.status_code in (401, 403, 503):
                logger.warning(
                    "scraper-service at %s rejected the dispatch with HTTP %s. "
                    "Verify SCRAPER_API_KEY is identical across catalog-service and "
                    "scraper-service.",
                    endpoint,
                    resp.status_code,
                )
                batch_log.status = "DISPATCH_FAILED"
                batch_log.error_message = (
                    f"HTTP {resp.status_code}: scraper-service rejected authentication. "
                    "Verify SCRAPER_API_KEY matches across catalog-service and scraper-service."
                )
                await session.flush()
                message = (
                    f"Scraper-service rejected the job with HTTP {resp.status_code} "
                    "due to failed X-API-Key authentication."
                )
            else:
                batch_log.status = "DISPATCH_FAILED"
                batch_log.error_message = f"HTTP {resp.status_code}: {resp.text}"
                await session.flush()
                message = f"Scraper-service returned HTTP {resp.status_code}."
        except Exception as exc:
            logger.warning("Could not reach scraper-service at %s: %s", endpoint, exc)
            batch_log.status = "QUEUED_OFFLINE"
            batch_log.error_message = str(exc)
            await session.flush()
            message = f"Job queued in catalog database (scraper-service offline: {exc})."

        return ScrapeTriggerResponse(
            job_id=job_id,
            status=batch_log.status,
            message=message,
            stores_targeted=targets,
            pointers_used=pointers_map,
        )
