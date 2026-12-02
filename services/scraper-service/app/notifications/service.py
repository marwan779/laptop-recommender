"""Scraper Notification Service dispatching status alerts to Slack Incoming Webhooks.

Normal SMTP email sending is disabled in favor of Slack webhook notifications.
"""

from __future__ import annotations

from concurrent.futures import Future

from app.common.email.service import EmailService
from app.common.logger import get_logger
from app.core.email_config import EmailSettings
from app.core.slack_config import SlackSettings, get_slack_settings
from app.notifications.slack import (
    ISlackNotifier,
    SlackWebhookNotifier,
    build_batch_finished_slack,
    build_single_finished_slack,
)
from app.schemas.email import BatchScrapeReport, ScraperFinishedReport

logger = get_logger("scraper.notifications")


class ScraperNotificationService(EmailService):
    """Service responsible for formatting scraper metrics and dispatching Slack webhook alerts."""

    def __init__(
        self,
        settings: EmailSettings | None = None,
        slack_settings: SlackSettings | None = None,
        slack_notifier: ISlackNotifier | None = None,
        preview_filename: str = "latest_scraper_report.html",
        max_workers: int = 2,
    ) -> None:
        super().__init__(
            settings=settings,
            preview_filename=preview_filename,
            max_workers=max_workers,
        )
        self.slack_settings = slack_settings or get_slack_settings()
        self.slack_notifier = slack_notifier or SlackWebhookNotifier(self.slack_settings)

    def send_scraper_finished_report(self, report: ScraperFinishedReport) -> bool:
        """Render and deliver a single scraper finished alert to Slack."""
        payload = build_single_finished_slack(report)
        return self.slack_notifier.send(payload)

    def send_scraper_finished_background(self, report: ScraperFinishedReport) -> Future[bool]:
        """Dispatch a single scraper finished Slack alert to the background thread pool."""
        logger.info(
            "Background Slack alert dispatched for '%s' [%s]...",
            report.target_name,
            report.status,
        )
        return self._executor.submit(self._safe_background_send, report)

    def _safe_background_send(self, report: ScraperFinishedReport) -> bool:
        """Internal worker function wrapped in try/except to prevent worker thread crashes."""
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
        """Generate and dispatch a consolidated batch report alert to Slack."""
        del recipients  # SMTP email recipients unused; notifications route to Slack webhook
        payload = build_batch_finished_slack(report)
        return self.slack_notifier.send(payload)
