"""Pure domain policy for behavioral anti-scraping detection."""

from __future__ import annotations

from dataclasses import dataclass

DETAIL_WINDOW_SECONDS = 600
MAX_DISTINCT_DETAILS_PER_WINDOW = 35

LIST_WINDOW_SECONDS = 300
MAX_CURSOR_PAGES_PER_WINDOW = 20

PRICE_HISTORY_WINDOW_SECONDS = 300
MAX_HISTORY_CALLS_PER_WINDOW = 25


@dataclass(frozen=True, slots=True)
class ScrapeDecision:
    """Result of evaluating a client's recent scraping behavior."""

    allowed: bool
    distinct_count: int
    limit: int
    retry_after_seconds: int = 0


def evaluate_scrape_risk(
    distinct_count: int,
    limit: int,
    window_seconds: int,
) -> ScrapeDecision:
    """Allow traffic within the threshold and reject excess enumeration with Retry-After."""
    if distinct_count > limit:
        return ScrapeDecision(
            allowed=False,
            distinct_count=distinct_count,
            limit=limit,
            retry_after_seconds=max(1, window_seconds),
        )
    return ScrapeDecision(
        allowed=True,
        distinct_count=distinct_count,
        limit=limit,
        retry_after_seconds=0,
    )
