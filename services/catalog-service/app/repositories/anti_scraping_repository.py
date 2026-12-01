"""Redis-backed distinct-key window tracker for behavioral anti-scraping."""

from __future__ import annotations

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.common.logger import get_logger
from app.core.config import settings

logger = get_logger("catalog.repositories.anti_scraping")


class AntiScrapingRepository:
    """Tracks distinct resource accesses per client IP over a sliding TTL window."""

    _shared_client: Redis | None = None

    @classmethod
    def _get_client(cls) -> Redis | None:
        if not settings.enable_anti_scraping or not settings.redis_url:
            return None
        if cls._shared_client is None:
            cls._shared_client = Redis.from_url(
                settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
            )
        return cls._shared_client

    async def record_distinct_access(
        self,
        *,
        bucket: str,
        client_ip: str,
        item_key: str,
        window_seconds: int,
    ) -> int | None:
        """Add `item_key` to the IP's Redis Set and return the distinct count, or None on fail-open."""
        client = self._get_client()
        if client is None:
            return None

        redis_key = f"sec:scrape:{bucket}:{client_ip}"
        try:
            async with client.pipeline(transaction=True) as pipe:
                pipe.sadd(redis_key, item_key)
                pipe.expire(redis_key, window_seconds, nx=True)
                pipe.scard(redis_key)
                results = await pipe.execute()
            return int(results[2])
        except (RedisError, OSError, ValueError) as exc:
            logger.warning("Anti-scraping Redis unavailable (fail-open): %s", exc)
            return None
