"""Slack Incoming Webhook notifier and Block Kit payload builders."""

from __future__ import annotations

from typing import Any, Protocol
from urllib.parse import urlparse

import httpx

from app.common.logger import get_logger
from app.core.slack_config import SlackSettings, get_slack_settings
from app.schemas.email import BatchScrapeReport, ScraperFinishedReport

logger = get_logger("scraper.notifications.slack")


class ISlackNotifier(Protocol):
    """Port for sending Slack webhook notifications."""

    def send(self, payload: dict[str, Any]) -> bool: ...


def _truncate(value: str, max_len: int) -> str:
    return value if len(value) <= max_len else f"{value[: max_len - 3]}..."


def build_single_finished_slack(report: ScraperFinishedReport) -> dict[str, Any]:
    """Build a Slack Block Kit payload for a single store/brand scrape report."""
    status_upper = (report.status or "UNKNOWN").upper()
    header_text = f"Scraper Finished: {report.target_name} ({status_upper})"
    fallback_text = (
        f"{header_text} | scraped={report.scraped_count} skipped={report.skipped_count} "
        f"duration={report.duration_seconds:.1f}s"
    )

    fields = [
        {"type": "mrkdwn", "text": f"*Target:*\n{report.target_name} ({report.target_type} / {report.mode})"},
        {"type": "mrkdwn", "text": f"*Status:*\n{status_upper}"},
        {"type": "mrkdwn", "text": f"*Items:*\n{report.scraped_count} scraped / {report.skipped_count} skipped"},
        {"type": "mrkdwn", "text": f"*Duration:*\n{report.duration_seconds:.1f}s"},
    ]

    blocks: list[dict[str, Any]] = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": _truncate(header_text, 150), "emoji": False},
        },
        {"type": "section", "fields": fields},
    ]

    if report.error_message:
        blocks.append(
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": f"*Error:*\n{_truncate(report.error_message, 500)}"},
            }
        )

    if report.latest_pointers:
        pointers = ", ".join(report.latest_pointers[:3])
        blocks.append(
            {
                "type": "context",
                "elements": [{"type": "mrkdwn", "text": f"Latest pointers: {_truncate(pointers, 200)}"}],
            }
        )

    return {"text": fallback_text, "blocks": blocks}


def build_batch_finished_slack(report: BatchScrapeReport) -> dict[str, Any]:
    """Build a Slack Block Kit payload for a consolidated multi-store batch report."""
    status_upper = (report.status or "UNKNOWN").upper()
    header_text = f"Scraper Batch ({report.batch_type}): {status_upper}"
    fallback_text = (
        f"{header_text} | targets={report.total_targets} scraped={report.total_scraped} "
        f"skipped={report.total_skipped} duration={report.duration_seconds:.1f}s"
    )

    fields = [
        {"type": "mrkdwn", "text": f"*Batch Type:*\n{report.batch_type}"},
        {"type": "mrkdwn", "text": f"*Status:*\n{status_upper}"},
        {
            "type": "mrkdwn",
            "text": f"*Targets / Items:*\n{report.total_targets} targets / {report.total_scraped} scraped",
        },
        {"type": "mrkdwn", "text": f"*Duration:*\n{report.duration_seconds:.1f}s"},
    ]

    blocks: list[dict[str, Any]] = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": _truncate(header_text, 150), "emoji": False},
        },
        {"type": "section", "fields": fields},
    ]

    if report.targets:
        summary_lines = [
            f"• *{t.target_name}*: {t.status} ({t.scraped_count} scraped, {t.skipped_count} skipped)"
            for t in report.targets[:10]
        ]
        blocks.append(
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": "\n".join(summary_lines)},
            }
        )

    return {"text": fallback_text, "blocks": blocks}


class SlackWebhookNotifier:
    """Fail-safe Slack Incoming Webhook client using httpx."""

    def __init__(self, settings: SlackSettings | None = None) -> None:
        self.settings = settings or get_slack_settings()

    def send(self, payload: dict[str, Any]) -> bool:
        """POST a JSON payload to the configured Slack webhook URL."""
        if not self.settings.is_configured:
            logger.debug("Slack webhook disabled or unconfigured; skipping alert.")
            return False

        webhook_url = self.settings.slack_webhook_url.strip()
        parsed = urlparse(webhook_url)
        if parsed.scheme != "https" or not parsed.netloc:
            logger.warning("Slack webhook URL is invalid or non-HTTPS; skipping alert.")
            return False

        try:
            resp = httpx.post(
                webhook_url,
                json=payload,
                timeout=max(1.0, float(self.settings.slack_timeout_seconds)),
            )
            if 200 <= resp.status_code < 300:
                return True
            logger.warning("Slack webhook returned HTTP %s: %s", resp.status_code, resp.text[:300])
            return False
        except Exception as exc:
            logger.warning("Failed to post Slack webhook alert: %s", exc)
            return False
