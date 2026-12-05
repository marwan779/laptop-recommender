"""Unit tests for the RabbitMQ drain-and-exit batch worker and consumer lifecycle tracking."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
import time
from typing import Any, Optional

from pydantic import BaseModel
import pytest

from app.common.messaging.contract import IMessageBroker
from app.infrastructure.jina_embedder import JinaV3EmbeddingFunction
from app.schemas.events import (
    EventType,
    ReviewsEnrichedPayload,
    ReviewsReadyEvent,
    ReviewsReadyPayload,
)
from app.services import recommendation_service as rec_service_module
from app.services.batch_worker import run_batch_drain
from app.services.messaging_consumer import AIRecommenderMessageConsumer


class _FakeBroker(IMessageBroker):
    """Minimal in-memory IMessageBroker double for batch worker unit tests."""

    def __init__(self) -> None:
        self._connected = False
        self.connect_calls = 0
        self.close_calls = 0
        self.subscriptions: list[dict[str, Any]] = []
        self.published: list[dict[str, Any]] = []
        self.registered_handler: Optional[Callable[[dict[str, Any]], Awaitable[None]]] = None

    @property
    def is_connected(self) -> bool:
        return self._connected

    async def connect(self) -> None:
        self._connected = True
        self.connect_calls += 1

    async def close(self) -> None:
        self._connected = False
        self.close_calls += 1

    async def publish(
        self,
        routing_key: str,
        message: BaseModel | dict[str, Any],
        exchange_name: str | None = None,
    ) -> None:
        self.published.append(
            {
                "routing_key": routing_key,
                "message": message,
                "exchange_name": exchange_name,
            }
        )

    async def subscribe(
        self,
        queue_name: str,
        routing_key: str,
        handler: Callable[[dict[str, Any]], Awaitable[None]],
        exchange_name: str | None = None,
        prefetch_count: int | None = None,
    ) -> None:
        self.registered_handler = handler
        self.subscriptions.append(
            {
                "queue_name": queue_name,
                "routing_key": routing_key,
                "exchange_name": exchange_name,
                "prefetch_count": prefetch_count,
            }
        )


def _make_reviews_ready_raw(job_id: str = "job-1") -> dict[str, Any]:
    event = ReviewsReadyEvent(
        payload=ReviewsReadyPayload(
            job_id=job_id,
            s3_key=f"reviews/raw/{job_id}.json",
            total_laptops=2,
            total_chassis=1,
        )
    )
    return event.model_dump()


def test_run_batch_drain_exits_on_idle_without_loading_jina(monkeypatch: pytest.MonkeyPatch) -> None:
    def _forbid_jina(*args: Any, **kwargs: Any) -> None:
        raise AssertionError("JinaV3EmbeddingFunction must not be initialized during idle drain")

    def _forbid_rec_service(*args: Any, **kwargs: Any) -> Any:
        raise AssertionError("get_recommendation_service must not be called during idle drain")

    monkeypatch.setattr(JinaV3EmbeddingFunction, "__init__", _forbid_jina)
    monkeypatch.setattr(rec_service_module, "get_recommendation_service", _forbid_rec_service)

    async def _run() -> None:
        broker = _FakeBroker()
        consumer = AIRecommenderMessageConsumer(broker=broker, inbox=None)

        summary = await run_batch_drain(
            broker,
            consumer,
            idle_timeout_seconds=0.05,
            max_runtime_seconds=2.0,
            poll_interval_seconds=0.01,
        )

        assert summary["exit_reason"] == "idle"
        assert summary["processed"] == 0
        assert summary["failed"] == 0
        assert broker.connect_calls == 1
        assert len(broker.subscriptions) == 1
        assert consumer._pipeline_service is None

    asyncio.run(_run())


def test_run_batch_drain_waits_for_in_flight_message_before_idle_exit() -> None:
    class _GatedPipelineService:
        def __init__(self) -> None:
            self.job_started = asyncio.Event()
            self.release_job = asyncio.Event()

        async def process_reviews_ready(self, *, job_id: str, s3_key: str) -> ReviewsEnrichedPayload:
            self.job_started.set()
            await self.release_job.wait()
            return ReviewsEnrichedPayload(
                job_id=job_id,
                s3_key=f"reviews/enriched/{job_id}.json",
                s3_bucket="test-bucket",
                total_chassis=1,
                total_laptops=2,
            )

    async def _run() -> None:
        broker = _FakeBroker()
        pipeline = _GatedPipelineService()
        consumer = AIRecommenderMessageConsumer(
            broker=broker,
            inbox=None,
            pipeline_service=pipeline,  # type: ignore[arg-type]
        )

        drain_task = asyncio.create_task(
            run_batch_drain(
                broker,
                consumer,
                idle_timeout_seconds=0.08,
                max_runtime_seconds=5.0,
                poll_interval_seconds=0.01,
            )
        )

        while broker.registered_handler is None:
            await asyncio.sleep(0.005)

        msg_task = asyncio.create_task(broker.registered_handler(_make_reviews_ready_raw("job-in-flight")))
        await pipeline.job_started.wait()

        assert consumer.in_flight_count == 1
        await asyncio.sleep(0.15)
        assert not drain_task.done()

        pipeline.release_job.set()
        await msg_task
        completed_at = time.monotonic()

        summary = await drain_task
        assert time.monotonic() - completed_at >= 0.06
        assert consumer.in_flight_count == 0
        assert summary["exit_reason"] == "idle"
        assert summary["processed"] == 1
        assert summary["failed"] == 0

    asyncio.run(_run())


def test_consumer_lifecycle_metrics_on_success_and_failure() -> None:
    class _SwitchablePipelineService:
        def __init__(self, consumer_ref: dict[str, AIRecommenderMessageConsumer]) -> None:
            self.consumer_ref = consumer_ref
            self.should_fail = False
            self.observed_in_flight: list[int] = []

        async def process_reviews_ready(self, *, job_id: str, s3_key: str) -> ReviewsEnrichedPayload:
            self.observed_in_flight.append(self.consumer_ref["consumer"].in_flight_count)
            await asyncio.sleep(0.01)
            if self.should_fail:
                raise RuntimeError("boom")
            return ReviewsEnrichedPayload(
                job_id=job_id,
                s3_key=f"reviews/enriched/{job_id}.json",
                s3_bucket="test-bucket",
                total_chassis=1,
                total_laptops=2,
            )

    async def _run() -> None:
        broker = _FakeBroker()
        holder: dict[str, AIRecommenderMessageConsumer] = {}
        pipeline = _SwitchablePipelineService(holder)
        consumer = AIRecommenderMessageConsumer(
            broker=broker,
            inbox=None,
            pipeline_service=pipeline,  # type: ignore[arg-type]
        )
        holder["consumer"] = consumer

        before_success = consumer.last_activity_monotonic
        await asyncio.sleep(0.01)
        await consumer.handle_reviews_ready_event(_make_reviews_ready_raw("job-ok"))

        assert pipeline.observed_in_flight == [1]
        assert consumer.in_flight_count == 0
        assert consumer.processed_count == 1
        assert consumer.failed_count == 0
        assert consumer.last_activity_monotonic > before_success
        assert broker.published[-1]["routing_key"] == EventType.REVIEWS_ENRICHED_EVENT

        pipeline.should_fail = True
        before_failure = consumer.last_activity_monotonic
        await asyncio.sleep(0.01)
        with pytest.raises(RuntimeError, match="boom"):
            await consumer.handle_reviews_ready_event(_make_reviews_ready_raw("job-fail"))

        assert pipeline.observed_in_flight == [1, 1]
        assert consumer.in_flight_count == 0
        assert consumer.processed_count == 1
        assert consumer.failed_count == 1
        assert consumer.last_activity_monotonic > before_failure
        assert broker.published[-1]["routing_key"] == EventType.REVIEWS_ENRICH_FAILED_EVENT

    asyncio.run(_run())
