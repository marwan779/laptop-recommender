"""Unit tests for scraper-service Slack webhook notifications and disabled email default."""

from unittest.mock import MagicMock, patch

from app.core.email_config import EmailSettings
from app.core.slack_config import SlackSettings
from app.notifications.service import ScraperNotificationService
from app.notifications.slack import (
    SlackWebhookNotifier,
    build_batch_finished_slack,
    build_single_finished_slack,
)
from app.schemas.email import BatchScrapeReport, ScraperFinishedReport, TargetSummaryItem


def test_email_notifications_disabled_by_default() -> None:
    assert EmailSettings.model_fields["email_notifications_enabled"].default is False


def test_slack_notifier_skips_when_disabled_or_unconfigured() -> None:
    notifier = SlackWebhookNotifier(
        SlackSettings(
            _env_file=None,
            slack_notifications_enabled=False,
            slack_webhook_url="https://hooks.slack.com/services/T/B/X",
        )
    )
    assert notifier.send({"text": "hello"}) is False

    notifier_empty = SlackWebhookNotifier(
        SlackSettings(_env_file=None, slack_notifications_enabled=True, slack_webhook_url="")
    )
    assert notifier_empty.send({"text": "hello"}) is False


def test_slack_notifier_rejects_non_https_url() -> None:
    notifier = SlackWebhookNotifier(
        SlackSettings(
            _env_file=None,
            slack_notifications_enabled=True,
            slack_webhook_url="http://hooks.slack.com/services/T/B/X",
        )
    )
    assert notifier.send({"text": "hello"}) is False


def test_slack_notifier_posts_https_payload_and_handles_failures() -> None:
    notifier = SlackWebhookNotifier(
        SlackSettings(
            _env_file=None,
            slack_notifications_enabled=True,
            slack_webhook_url="https://hooks.slack.com/services/T/B/X",
        )
    )
    ok_resp = MagicMock(status_code=200, text="ok")
    with patch("app.notifications.slack.httpx.post", return_value=ok_resp) as mock_post:
        assert notifier.send({"text": "test"}) is True
        mock_post.assert_called_once()

    err_resp = MagicMock(status_code=500, text="server error")
    with patch("app.notifications.slack.httpx.post", return_value=err_resp):
        assert notifier.send({"text": "test"}) is False


def test_scraper_notification_service_routes_single_and_batch_to_slack() -> None:
    spy_slack = MagicMock()
    spy_slack.send.return_value = True
    svc = ScraperNotificationService(
        settings=EmailSettings(_env_file=None),
        slack_settings=SlackSettings(
            _env_file=None,
            slack_notifications_enabled=True,
            slack_webhook_url="https://hooks.slack.com/services/T/B/X",
        ),
        slack_notifier=spy_slack,
    )

    single = ScraperFinishedReport(
        target_type="store",
        target_key="compumarts",
        target_name="Compumarts",
        status="SUCCESS",
        mode="Level 2",
        scraped_count=120,
        skipped_count=5,
        duration_seconds=12.4,
        latest_pointers=["ASUS TUF A16"],
    )
    assert svc.send_scraper_finished_report(single) is True

    batch = BatchScrapeReport(
        batch_type="store",
        status="SUCCESS",
        total_targets=1,
        total_scraped=120,
        total_skipped=5,
        duration_seconds=12.4,
        started_at="2026-12-02T07:00:00Z",
        finished_at="2026-12-02T07:00:12Z",
        targets=[
            TargetSummaryItem(
                target_type="store",
                target_key="compumarts",
                target_name="Compumarts",
                status="SUCCESS",
                mode="Level 2",
                scraped_count=120,
                skipped_count=5,
            )
        ],
    )
    assert svc.send_batch_report(batch) is True
    assert spy_slack.send.call_count == 2

    built_single = build_single_finished_slack(single)
    built_batch = build_batch_finished_slack(batch)
    assert "Compumarts" in built_single["text"]
    assert "store" in built_batch["text"]
