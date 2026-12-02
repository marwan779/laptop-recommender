"""Configuration for Slack Incoming Webhook notifications."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class SlackSettings(BaseSettings):
    """Settings for Slack Incoming Webhook delivery."""

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent.parent.parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    slack_notifications_enabled: bool = True
    slack_webhook_url: str = ""
    slack_timeout_seconds: float = 5.0

    @property
    def is_configured(self) -> bool:
        """Return True when Slack alerts are enabled and a webhook URL is set."""
        return self.slack_notifications_enabled and bool(self.slack_webhook_url.strip())


@lru_cache(maxsize=1)
def get_slack_settings() -> SlackSettings:
    """Singleton provider for SlackSettings."""
    return SlackSettings()
