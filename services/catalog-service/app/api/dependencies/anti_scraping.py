"""FastAPI dependencies enforcing behavioral anti-scraping & recommendation request proofs."""

from __future__ import annotations

import ipaddress

from fastapi import Depends, Header, HTTPException, Query, Request, status

from app.common.logger import get_logger
from app.core.config import settings
from app.domain.security.anti_scraping import (
    DETAIL_WINDOW_SECONDS,
    LIST_WINDOW_SECONDS,
    MAX_CURSOR_PAGES_PER_WINDOW,
    MAX_DISTINCT_DETAILS_PER_WINDOW,
    MAX_HISTORY_CALLS_PER_WINDOW,
    PRICE_HISTORY_WINDOW_SECONDS,
    evaluate_scrape_risk,
)
from app.domain.security.request_nonce import verify_recommend_token
from app.repositories.anti_scraping_repository import AntiScrapingRepository

logger = get_logger("catalog.api.anti_scraping")


def _is_trusted_proxy(peer_host: str | None) -> bool:
    if not peer_host:
        return False
    try:
        ip = ipaddress.ip_address(peer_host)
        return ip.is_private or ip.is_loopback
    except ValueError:
        return False


def _extract_client_ip(request: Request) -> str:
    peer = request.client.host if request.client else None
    if _is_trusted_proxy(peer):
        cf_ip = (request.headers.get("cf-connecting-ip") or "").strip()
        if cf_ip:
            return cf_ip
        x_real = (request.headers.get("x-real-ip") or "").strip()
        if x_real:
            return x_real
    return peer or "unknown"


async def _enforce_distinct_limit(
    *,
    request: Request,
    bucket: str,
    item_key: str,
    limit: int,
    window_seconds: int,
) -> None:
    if not settings.enable_anti_scraping:
        return

    client_ip = _extract_client_ip(request)
    repo = AntiScrapingRepository()
    distinct_count = await repo.record_distinct_access(
        bucket=bucket,
        client_ip=client_ip,
        item_key=item_key,
        window_seconds=window_seconds,
    )
    if distinct_count is None:
        return

    decision = evaluate_scrape_risk(distinct_count, limit, window_seconds)
    if not decision.allowed:
        logger.warning(
            "scrape_guard_triggered bucket=%s ip=%s distinct=%d limit=%d",
            bucket,
            client_ip,
            decision.distinct_count,
            decision.limit,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many distinct catalog requests. Please try again later.",
            headers={"Retry-After": str(decision.retry_after_seconds)},
        )


async def guard_catalog_pagination(
    request: Request,
    cursor: str | None = Query(default=None),
) -> None:
    """Guard paginated catalog browsing against rapid cursor walking."""
    if not cursor:
        return
    await _enforce_distinct_limit(
        request=request,
        bucket="cursor",
        item_key=cursor,
        limit=MAX_CURSOR_PAGES_PER_WINDOW,
        window_seconds=LIST_WINDOW_SECONDS,
    )


async def guard_laptop_detail_enumeration(
    laptop_id: str,
    request: Request,
) -> None:
    """Guard detail endpoint against systematic laptop enumeration."""
    await _enforce_distinct_limit(
        request=request,
        bucket="detail",
        item_key=laptop_id.strip().lower(),
        limit=MAX_DISTINCT_DETAILS_PER_WINDOW,
        window_seconds=DETAIL_WINDOW_SECONDS,
    )


async def guard_price_history_enumeration(
    laptop_id: str,
    request: Request,
) -> None:
    """Guard price-history endpoint against systematic scraping."""
    await _enforce_distinct_limit(
        request=request,
        bucket="history",
        item_key=laptop_id.strip().lower(),
        limit=MAX_HISTORY_CALLS_PER_WINDOW,
        window_seconds=PRICE_HISTORY_WINDOW_SECONDS,
    )


async def verify_recommendation_nonce(
    request: Request,
    x_recommend_token: str | None = Header(default=None, alias="X-Recommend-Token"),
) -> None:
    """Verify short-lived HMAC token when `require_recommend_nonce` is enabled."""
    if not settings.require_recommend_nonce:
        return
    if not verify_recommend_token(x_recommend_token, settings.recommend_nonce_secret):
        logger.warning("invalid_recommend_nonce ip=%s", _extract_client_ip(request))
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing or expired recommendation session token.",
        )
