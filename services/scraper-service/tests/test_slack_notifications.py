"""Unit tests for scraper-service notification publishing to notifications-service."""

from unittest.mock import AsyncMock, MagicMock, patch

from app.core.email_config import EmailSettings
from app.notifications.publisher import RabbitMQNotificationPublisher
from app.notifications.service import ScraperNotificationService
from app.schemas.email import BatchScrapeReport, ScraperFinishedReport, TargetSummaryItem
from app.schemas.notifications import ROUTING_KEY_EMAIL_SEND, ROUTING_KEY_SLACK_SEND


def test_email_notifications_disabled_by_default() -> None:
    assert EmailSettings.model_fields["email_notifications_enabled"].default is False


def test_rabbitmq_publisher_publishes_slack_and_email_envelopes() -> None:
    mock_broker = MagicMock()
    mock_broker.connect = AsyncMock()
    mock_broker.publish = AsyncMock()
    mock_broker.close = AsyncMock()

    publisher = RabbitMQNotificationPublisher()
    with patch("app.notifications.publisher.RabbitMQBroker", return_value=mock_broker):
        assert publisher.publish_slack("scraper_finished", {"target_name": "Compumarts"}) is True
        assert publisher.publish_email("ops@example.com", "Ops", "scraper_batch", {"status": "SUCCESS"}) is True

    assert mock_broker.publish.await_count == 2
    first_call = mock_broker.publish.await_args_list[0].kwargs
    second_call = mock_broker.publish.await_args_list[1].kwargs
    assert first_call["routing_key"] == ROUTING_KEY_SLACK_SEND
    assert first_call["message"].event_type == ROUTING_KEY_SLACK_SEND
    assert first_call["message"].payload["template_id"] == "scraper_finished"

    assert second_call["routing_key"] == ROUTING_KEY_EMAIL_SEND
    assert second_call["message"].event_type == ROUTING_KEY_EMAIL_SEND
    assert second_call["message"].payload["to_email"] == "ops@example.com"
    assert second_call["message"].payload["template_id"] == "scraper_batch"


def test_rabbitmq_publisher_is_fail_safe_on_broker_error() -> None:
    mock_broker = MagicMock()
    mock_broker.connect = AsyncMock(side_effect=RuntimeError("broker down"))
    mock_broker.close = AsyncMock()

    publisher = RabbitMQNotificationPublisher()
    with patch("app.notifications.publisher.RabbitMQBroker", return_value=mock_broker):
        assert publisher.publish_slack("scraper_finished", {"target_name": "Compumarts"}) is False


def test_scraper_notification_service_routes_single_and_batch_to_publisher() -> None:
    spy_publisher = MagicMock()
    spy_publisher.publish_slack.return_value = True
    spy_publisher.publish_email.return_value = True
    svc = ScraperNotificationService(
        settings=EmailSettings(_env_file=None, email_notifications_enabled=False),
        publisher=spy_publisher,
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
    assert spy_publisher.publish_slack.call_count == 2
    assert spy_publisher.publish_email.call_count == 0
    assert spy_publisher.publish_slack.call_args_list[0].kwargs["template_id"] == "scraper_finished"
    assert spy_publisher.publish_slack.call_args_list[1].kwargs["template_id"] == "scraper_batch"
    svc.shutdown(wait=False)
