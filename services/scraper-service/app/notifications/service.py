"""Scraper Notification Service publishing alert DTOs to notifications-service."""

from __future__ import annotations

from concurrent.futures import Future, ThreadPoolExecutor

from app.common.logger import get_logger
from app.core.email_config import EmailSettings, get_email_settings
from app.notifications.publisher import INotificationPublisher, RabbitMQNotificationPublisher
from app.schemas.email import BatchScrapeReport, ScraperFinishedReport

logger = get_logger("scraper.notifications")


class ScraperNotificationService:
    """Publishes scraper completion and batch summary DTOs to RabbitMQ."""

    def __init__(
        self,
        settings: EmailSettings | None = None,
        publisher: INotificationPublisher | None = None,
        max_workers: int = 2,
    ) -> None:
        self.settings = settings or get_email_settings()
        self.publisher = publisher or RabbitMQNotificationPublisher()
        self._executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="scraper_notif")

    def send_scraper_finished_report(self, report: ScraperFinishedReport) -> bool:
        """Publish a single scraper finished report to Slack (and Email if enabled)."""
        data = report.model_dump(mode="json")
        slack_ok = self.publisher.publish_slack(
            template_id="scraper_finished",
            template_data=data,
        )
        email_ok = True
        if self.settings.email_notifications_enabled and self.settings.parsed_recipients:
            for recipient in self.settings.parsed_recipients:
                sent = self.publisher.publish_email(
                    to_email=recipient,
                    to_name="",
                    template_id="scraper_finished",
                    template_data=data,
                )
                email_ok = email_ok and sent
        return slack_ok and email_ok

    def send_scraper_finished_background(self, report: ScraperFinishedReport) -> Future[bool]:
        """Dispatch a single scraper finished notification to the background thread pool."""
        logger.info(
            "Background notification dispatched for '%s' [%s]...",
            report.target_name,
            report.status,
        )
        return self._executor.submit(self._safe_background_send, report)

    def _safe_background_send(self, report: ScraperFinishedReport) -> bool:
        try:
            return self.send_scraper_finished_report(report)
        except Exception as exc:
            logger.error(
                "Background notification worker error for '%s': %s",
                report.target_name,
                exc,
                exc_info=True,
            )
            return False

    def send_batch_report(
        self,
        report: BatchScrapeReport,
        recipients: list[str] | None = None,
    ) -> bool:
        """Publish a consolidated batch report to Slack (and Email if enabled)."""
        data = report.model_dump(mode="json")
        slack_ok = self.publisher.publish_slack(
            template_id="scraper_batch",
            template_data=data,
        )
        target_recipients = (
            recipients
            if recipients is not None
            else (self.settings.parsed_recipients if self.settings.email_notifications_enabled else [])
        )
        email_ok = True
        for recipient in target_recipients:
            sent = self.publisher.publish_email(
                to_email=recipient,
                to_name="",
                template_id="scraper_batch",
                template_data=data,
            )
            email_ok = email_ok and sent
        return slack_ok and email_ok

    def shutdown(self, wait: bool = True) -> None:
        """Shut down the background notification thread pool."""
        self._executor.shutdown(wait=wait)
