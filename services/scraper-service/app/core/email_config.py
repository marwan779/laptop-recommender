from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# test -release
class EmailSettings(BaseSettings):
    """Configuration for scraper-service email notification publishing."""

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent.parent.parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Comma-separated list of recipient emails, or a single email string
    report_recipients: str = ""

    # Global master switch (disabled by default in favor of Slack webhook alerts)
    email_notifications_enabled: bool = False

    @property
    def parsed_recipients(self) -> list[str]:
        """Return a clean list of recipient email addresses."""
        if not self.report_recipients:
            return []
        if isinstance(self.report_recipients, list):
            return [str(r).strip() for r in self.report_recipients if str(r).strip()]
        return [r.strip() for r in str(self.report_recipients).split(",") if r.strip()]


@lru_cache(maxsize=1)
def get_email_settings() -> EmailSettings:
    """Singleton provider for EmailSettings."""
    return EmailSettings()
