"""Ephemeral RabbitMQ drain-and-exit batch worker for ai-recommender-service.

Intended for scheduled Cron execution without starting `uvicorn` and without
eagerly loading Jina-v3 / PyTorch into RAM when the queue is empty.
"""

from __future__ import annotations

import asyncio
import os
import signal
import time
from typing import Any, Optional

from app.common.cache import ICacheProvider, InMemoryCacheProvider, RedisCacheProvider
from app.common.logger import configure_logging, get_logger
from app.common.messaging import IMessageBroker, RabbitMQBroker, RedisInboxDeduplicator
from app.services.messaging_consumer import AIRecommenderMessageConsumer

logger = get_logger("ai_recommender.services.batch_worker")


def _parse_float_env(name: str, default: float, *, minimum: float = 0.01) -> float:
    """Read a positive float environment variable with a safe fallback."""
    raw = (os.getenv(name) or "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError:
        logger.warning("Invalid %s=%r; falling back to %s.", name, raw, default)
        return default
    return max(minimum, value)


async def run_batch_drain(
    broker: IMessageBroker,
    consumer: AIRecommenderMessageConsumer,
    *,
    idle_timeout_seconds: float = 15.0,
    max_runtime_seconds: float = 1800.0,
    poll_interval_seconds: float = 1.0,
    stop_event: Optional[asyncio.Event] = None,
) -> dict[str, Any]:
    """Connect broker if needed, start consumer, and drain until idle/timeout/signal."""
    if not broker.is_connected:
        await broker.connect()
    await consumer.start_listening()

    start_monotonic = time.monotonic()
    exit_reason = "idle"

    while True:
        now = time.monotonic()
        elapsed = now - start_monotonic
        last_activity = max(consumer.last_activity_monotonic, start_monotonic)
        idle_elapsed = now - last_activity

        if consumer.in_flight_count == 0:
            if stop_event is not None and stop_event.is_set():
                exit_reason = "signal"
                break
            if elapsed >= max_runtime_seconds:
                exit_reason = "max_runtime"
                break
            if idle_elapsed >= idle_timeout_seconds:
                exit_reason = "idle"
                break

        if stop_event is not None and not stop_event.is_set():
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=poll_interval_seconds)
            except asyncio.TimeoutError:
                pass
        else:
            await asyncio.sleep(poll_interval_seconds)

    return {
        "processed": consumer.processed_count,
        "failed": consumer.failed_count,
        "elapsed_s": round(time.monotonic() - start_monotonic, 3),
        "exit_reason": exit_reason,
    }


async def run_worker() -> int:
    """Wire cache, inbox, broker, and consumer; drain RabbitMQ and exit cleanly."""
    configure_logging()

    idle_timeout_seconds = _parse_float_env("BATCH_IDLE_TIMEOUT_SECONDS", 15.0)
    max_runtime_seconds = _parse_float_env("BATCH_MAX_RUNTIME_SECONDS", 1800.0)
    poll_interval_seconds = _parse_float_env("BATCH_POLL_INTERVAL_SECONDS", 1.0)

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except (NotImplementedError, RuntimeError, ValueError):
            pass

    cache: ICacheProvider
    redis_cache = RedisCacheProvider()
    await redis_cache.connect()
    if await redis_cache.health_check():
        cache = redis_cache
    else:
        await redis_cache.close()
        memory_cache = InMemoryCacheProvider()
        await memory_cache.connect()
        cache = memory_cache
        logger.info("Using InMemoryCacheProvider fallback while Redis is offline.")

    inbox = RedisInboxDeduplicator(cache=cache)
    broker = RabbitMQBroker()
    consumer = AIRecommenderMessageConsumer(broker=broker, inbox=inbox)

    try:
        summary = await run_batch_drain(
            broker,
            consumer,
            idle_timeout_seconds=idle_timeout_seconds,
            max_runtime_seconds=max_runtime_seconds,
            poll_interval_seconds=poll_interval_seconds,
            stop_event=stop_event,
        )
        logger.info(
            "Batch worker finished [exit_reason=%s, processed=%d, failed=%d, elapsed_s=%.3f]",
            summary["exit_reason"],
            summary["processed"],
            summary["failed"],
            summary["elapsed_s"],
        )
        return 0
    except Exception as exc:
        logger.error("Batch worker failed fatally: %s", exc, exc_info=True)
        return 1
    finally:
        if broker.is_connected:
            try:
                await broker.close()
            except Exception as exc:
                logger.warning("Error during RabbitMQ shutdown: %s", exc)
        try:
            await cache.close()
        except Exception as exc:
            logger.warning("Error during cache shutdown: %s", exc)


def main() -> int:
    """Synchronous CLI entrypoint for `python -m app.services.batch_worker`."""
    return asyncio.run(run_worker())


__all__ = ["main", "run_batch_drain", "run_worker"]


if __name__ == "__main__":
    raise SystemExit(main())
