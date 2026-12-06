"""Unit tests for email schemas, templates, email service edge cases, and orchestrator request normalization."""

from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

from app.core.email_config import EmailSettings
from app.schemas.email import (
    BatchScrapeReport,
    ScraperFinishedReport,
    TargetSummaryItem,
)
from app.schemas.laptop import BrandCatalogResult, StoreCatalogResult
from app.schemas.orchestrator import ScrapeRequest, ScrapeResponse, ScrapeTargetResult
from app.notifications.service import ScraperNotificationService as EmailService


# =============================================================================
# 1. Orchestrator ScrapeRequest Validators & Normalization
# =============================================================================


def test_scrape_request_normalize_targets_various_inputs():
    """Verify normalize_targets handles None, strings, lists with placeholders, and edge cases."""
    # None -> 'all'
    req_none = ScrapeRequest(target_type="brand", targets=None)
    assert req_none.targets == "all"

    # 'all', empty string, or 'string' placeholder -> 'all'
    assert ScrapeRequest(target_type="brand", targets="all").targets == "all"
    assert ScrapeRequest(target_type="brand", targets="").targets == "all"
    assert ScrapeRequest(target_type="brand", targets="  ").targets == "all"
    assert ScrapeRequest(target_type="brand", targets="string").targets == "all"
    assert ScrapeRequest(target_type="brand", targets="STRING").targets == "all"

    # Single string brand -> ['asus']
    assert ScrapeRequest(target_type="brand", targets="Asus").targets == ["asus"]

    # List with dummy placeholders filtered out
    req_list = ScrapeRequest(
        target_type="brand",
        targets=["asus", "string", "None", "null", "  ", "GIGABYTE"],
    )
    assert req_list.targets == ["asus", "gigabyte"]

    # List of only dummy placeholders -> falls back to 'all'
    req_dummy_list = ScrapeRequest(target_type="brand", targets=["string", "none", " "])
    assert req_dummy_list.targets == "all"


def test_scrape_request_normalize_positive_ints_boundary_cases():
    """Verify normalize_positive_ints converts 0, negative values, and non-ints to None."""
    # None stays None
    assert ScrapeRequest(target_type="brand", max_pages=None).max_pages is None
    assert ScrapeRequest(target_type="brand", limit=None).limit is None

    # Positive integer kept
    assert ScrapeRequest(target_type="brand", max_pages=5).max_pages == 5
    assert ScrapeRequest(target_type="brand", limit=10).limit == 10

    # Boundary 0 and negative integers converted to None
    assert ScrapeRequest(target_type="brand", max_pages=0).max_pages is None
    assert ScrapeRequest(target_type="brand", max_pages=-1).max_pages is None
    assert ScrapeRequest(target_type="brand", limit=0).limit is None
    assert ScrapeRequest(target_type="brand", limit=-5).limit is None

    # String representation of positive int converted
    assert ScrapeRequest(target_type="brand", limit="15").limit == 15

    # Non-convertible string or type converted to None
    assert ScrapeRequest(target_type="brand", limit="invalid_number").limit is None


def test_scrape_request_normalize_until_model_branches():
    """Verify normalize_until_model handles single strings, lists, placeholders, and None."""
    # None
    assert ScrapeRequest(target_type="brand", until_model=None).until_model is None

    # String placeholders converted to None
    assert ScrapeRequest(target_type="brand", until_model="").until_model is None
    assert ScrapeRequest(target_type="brand", until_model="   ").until_model is None
    assert ScrapeRequest(target_type="brand", until_model="string").until_model is None
    assert ScrapeRequest(target_type="brand", until_model="none").until_model is None
    assert ScrapeRequest(target_type="brand", until_model="null").until_model is None

    # Valid string
    assert ScrapeRequest(target_type="brand", until_model="  S5452  ").until_model == "S5452"

    # List of strings with placeholders filtered
    req_list = ScrapeRequest(target_type="brand", until_model=["S5452", "string", "none", "FA506"])
    assert req_list.until_model == ["S5452", "FA506"]

    # List with only placeholders -> None
    assert ScrapeRequest(target_type="brand", until_model=["string", "null"]).until_model is None


def test_scrape_request_normalize_output_dir_branches():
    """Verify normalize_output_dir handles None, empty strings, placeholders, and valid paths."""
    assert ScrapeRequest(target_type="brand", output_dir=None).output_dir is None
    assert ScrapeRequest(target_type="brand", output_dir="").output_dir is None
    assert ScrapeRequest(target_type="brand", output_dir="   ").output_dir is None
    assert ScrapeRequest(target_type="brand", output_dir="string").output_dir is None
    assert ScrapeRequest(target_type="brand", output_dir="none").output_dir is None
    assert ScrapeRequest(target_type="brand", output_dir="null").output_dir is None

    assert ScrapeRequest(target_type="brand", output_dir="  scraping-results  ").output_dir == "scraping-results"


# =============================================================================
# 2. Email Schema: BatchScrapeReport from ScrapeResponse
# =============================================================================


def test_batch_scrape_report_from_scrape_response_all_successful():
    """Verify BatchScrapeReport construction when all targets succeed."""
    start_time = datetime(2026, 10, 1, 10, 0, 0)
    end_time = start_time + timedelta(seconds=12.5)

    brand_cat = BrandCatalogResult(
        brand="ASUS",
        official_catalog_url="https://asus.com",
        scrape_mode="level1",
        total_laptops=5,
        total_skipped=1,
        latest_pointers=["Zenbook 14", "Vivobook 15"],
        laptops=[],
    )

    store_cat = StoreCatalogResult(
        store_name="Compumarts",
        store_key="compumarts",
        store_domain="compumarts.com",
        scrape_mode="level1",
        total_products=10,
        total_skipped=2,
        latest_pointers=["Dell G15"],
        products=[],
    )

    response = ScrapeResponse(
        results=[
            ScrapeTargetResult(
                target_type="brand",
                target_key="asus",
                target_name="ASUS",
                level=1,
                items_scraped=5,
                brand_result=brand_cat,
            ),
            ScrapeTargetResult(
                target_type="store",
                target_key="compumarts",
                target_name="Compumarts",
                level=1,
                items_scraped=10,
                store_result=store_cat,
            ),
        ],
        total_targets=2,
        total_items_scraped=15,
        started_at=start_time.isoformat(),
        finished_at=end_time.isoformat(),
    )

    req = ScrapeRequest(target_type="brand", targets="all")
    report = BatchScrapeReport.from_scrape_response(response, req)

    assert report.batch_type == "brand"
    assert report.status == "SUCCESS"
    assert report.total_targets == 2
    assert report.total_scraped == 15
    assert report.total_skipped == 3  # 1 + 2
    assert report.duration_seconds == 12.5
    assert len(report.targets) == 2

    asus_item = report.targets[0]
    assert asus_item.status == "SUCCESS"
    assert asus_item.scraped_count == 5
    assert asus_item.skipped_count == 1
    assert asus_item.latest_pointers == ["Zenbook 14", "Vivobook 15"]

    comp_item = report.targets[1]
    assert comp_item.status == "SUCCESS"
    assert comp_item.scraped_count == 10
    assert comp_item.skipped_count == 2


def test_batch_scrape_report_from_scrape_response_partial_and_total_failure():
    """Verify BatchScrapeReport statuses: PARTIAL_SUCCESS and FAILED."""
    start_time = datetime(2026, 10, 1, 10, 0, 0)

    # 1. Partial success: 1 success, 1 failure
    response_partial = ScrapeResponse(
        results=[
            ScrapeTargetResult(
                target_type="brand",
                target_key="asus",
                target_name="ASUS",
                level=1,
                items_scraped=5,
            ),
            ScrapeTargetResult(
                target_type="brand",
                target_key="lenovo",
                target_name="Lenovo",
                level=1,
                items_scraped=0,
                error="Network timeout",
            ),
        ],
        total_targets=2,
        total_items_scraped=5,
        started_at=start_time.isoformat(),
        finished_at=None,  # Tests finished_at is None fallback
    )
    req = ScrapeRequest(target_type="brand", targets=["asus", "lenovo"])
    report_partial = BatchScrapeReport.from_scrape_response(response_partial, req)
    assert report_partial.status == "PARTIAL_SUCCESS"
    assert report_partial.targets[1].status == "FAILED"
    assert report_partial.targets[1].error_message == "Network timeout"

    # 2. Total failure: all targets fail
    response_failed = ScrapeResponse(
        results=[
            ScrapeTargetResult(
                target_type="brand",
                target_key="asus",
                target_name="ASUS",
                level=1,
                items_scraped=0,
                error="HTTP 503",
            ),
        ],
        total_targets=1,
        total_items_scraped=0,
        started_at="invalid-iso-date",  # Tests datetime parsing exception handling
        finished_at="invalid-iso-date",
    )
    report_failed = BatchScrapeReport.from_scrape_response(response_failed, req)
    assert report_failed.status == "FAILED"
    assert report_failed.duration_seconds == 0.0


# =============================================================================
# 3. ScraperNotificationService Edge Cases & Error Handling
# =============================================================================


def test_email_service_disabled_notifications():
    """When email_notifications_enabled is False, send_batch_report only publishes to Slack."""
    settings = EmailSettings(_env_file=None, email_notifications_enabled=False, report_recipients="ops@example.com")
    mock_publisher = MagicMock()
    mock_publisher.publish_slack.return_value = True
    service = EmailService(settings=settings, publisher=mock_publisher)

    batch_report = BatchScrapeReport(
        batch_type="brand",
        status="SUCCESS",
        started_at="",
        finished_at="",
    )
    assert service.send_batch_report(batch_report) is True
    mock_publisher.publish_slack.assert_called_once()
    mock_publisher.publish_email.assert_not_called()
    service.shutdown(wait=False)


def test_email_service_send_batch_report_defaults():
    """Verify send_batch_report publishes Slack and Email DTOs when email is enabled."""
    settings = EmailSettings(
        _env_file=None,
        email_notifications_enabled=True,
        report_recipients="rep1@example.com, rep2@example.com",
    )
    mock_publisher = MagicMock()
    mock_publisher.publish_slack.return_value = True
    mock_publisher.publish_email.return_value = True
    service = EmailService(settings=settings, publisher=mock_publisher)

    batch_report = BatchScrapeReport(
        batch_type="store",
        status="SUCCESS",
        started_at="2026-10-01T12:00:00",
        finished_at="2026-10-01T12:00:10",
    )

    assert service.send_batch_report(batch_report) is True
    mock_publisher.publish_slack.assert_called_once()
    assert mock_publisher.publish_slack.call_args.kwargs["template_id"] == "scraper_batch"
    assert mock_publisher.publish_email.call_count == 2
    service.shutdown(wait=False)


def test_email_service_safe_background_send_handles_worker_exception():
    """Verify _safe_background_send catches unexpected exceptions in worker thread."""
    service = EmailService(publisher=MagicMock())
    report = ScraperFinishedReport(
        target_name="Faulty Target",
        target_type="brand",
        target_key="faulty",
        status="FAILED",
        mode="Level 1",
    )

    with patch.object(service, "send_scraper_finished_report", side_effect=RuntimeError("Worker thread crash")):
        success = service._safe_background_send(report)
        assert success is False
    service.shutdown(wait=False)
