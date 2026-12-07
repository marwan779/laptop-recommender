"""Unit tests for batch_worker orchestration and enrichment scoring helpers."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock

import numpy as np

from app.domain.enrichment.models import ASPECT_KEYS
from app.domain.enrichment.scoring import _compute_zero_llm_aspect_scores, _score_snippets_from_vectors
from app.services import batch_worker


def test_parse_float_env_paths(monkeypatch) -> None:
    monkeypatch.delenv("BATCH_TEST_FLOAT", raising=False)
    assert batch_worker._parse_float_env("BATCH_TEST_FLOAT", 15.0) == 15.0

    monkeypatch.setenv("BATCH_TEST_FLOAT", "not-a-float")
    assert batch_worker._parse_float_env("BATCH_TEST_FLOAT", 12.0) == 12.0

    monkeypatch.setenv("BATCH_TEST_FLOAT", "-5.0")
    assert batch_worker._parse_float_env("BATCH_TEST_FLOAT", 12.0, minimum=0.5) == 0.5

    monkeypatch.setenv("BATCH_TEST_FLOAT", "3.25")
    assert batch_worker._parse_float_env("BATCH_TEST_FLOAT", 12.0) == 3.25


def test_run_worker_fallback_and_failure(monkeypatch) -> None:
    class _FakeRedisCache:
        async def connect(self):
            return None

        async def health_check(self):
            return False

        async def close(self):
            return None

    class _FakeMemCache:
        async def connect(self):
            return None

        async def close(self):
            return None

    class _FakeBroker:
        def __init__(self) -> None:
            self.is_connected = True

        async def connect(self):
            self.is_connected = True

        async def close(self):
            self.is_connected = False

    monkeypatch.setattr(batch_worker, "RedisCacheProvider", _FakeRedisCache)
    monkeypatch.setattr(batch_worker, "InMemoryCacheProvider", _FakeMemCache)
    monkeypatch.setattr(batch_worker, "RabbitMQBroker", _FakeBroker)
    monkeypatch.setattr(batch_worker, "configure_logging", lambda: None)

    async def fake_drain(broker, consumer, **kwargs):
        return {"exit_reason": "idle", "processed": 2, "failed": 0, "elapsed_s": 0.1}

    monkeypatch.setattr(batch_worker, "run_batch_drain", fake_drain)
    assert asyncio.run(batch_worker.run_worker()) == 0

    monkeypatch.setattr(batch_worker, "run_batch_drain", AsyncMock(side_effect=RuntimeError("boom")))
    assert asyncio.run(batch_worker.run_worker()) == 1


def test_enrichment_zero_llm_aspect_scores_and_vector_selection() -> None:
    specs = {"category": "gaming", "gpu": "RTX 4060", "battery_whr": 56.0, "chassis_material": "aluminum"}
    empty_scores = _compute_zero_llm_aspect_scores([], doc_count=0, specs=specs)
    assert set(empty_scores.keys()) == set(ASPECT_KEYS)

    rows = [
        {
            "text": "The aluminum lid feels sturdy and keyboard is crisp and fans stay quiet",
            "polarity": "pro",
            "pro_sims": [0.45, 0.50, 0.55, 0.52, 0.42],
            "con_sims": [0.10, 0.10, 0.10, 0.10, 0.10],
        },
        {
            "text": "No flex on the hinge, runs cool under gaming load",
            "polarity": "pro",
            "pro_sims": [0.60, 0.40, 0.50, 0.40, 0.35],
            "con_sims": [0.12, 0.12, 0.15, 0.12, 0.12],
        },
        {
            "text": "Screen wobble when typing and loud fan whine",
            "polarity": "con",
            "pro_sims": [0.10, 0.10, 0.10, 0.10, 0.10],
            "con_sims": [0.20, 0.55, 0.50, 0.25, 0.20],
        },
    ]
    scored = _compute_zero_llm_aspect_scores(rows, doc_count=3, specs=specs)
    assert all(35.0 <= v <= 95.0 for v in scored.values())

    # Empty candidates branch
    anchors = {
        "pro": np.eye(5, 8, dtype=float),
        "con": np.eye(5, 8, dtype=float) * 0.3,
        "noise": np.zeros(8, dtype=float),
    }
    empty_vec_out = _score_snippets_from_vectors("ck1", [], 0, specs, np.empty((0, 8)), anchors)
    assert empty_vec_out["candidate_count"] == 0

    cands = [
        {"text": "Cool thermals under sustained gaming load", "source": "reddit", "title": "Review", "date": "2026-01-01", "source_weight": 1.0},
        {"text": "Quiet fans during coding sessions", "source": "youtube", "title": "Review", "date": "2026-01-02", "source_weight": 1.1},
    ]
    vecs = np.array(
        [
            [0.9, 0.1, 0.0, 0.0, 0.0, 0.1, 0.1, 0.1],
            [0.0, 0.9, 0.0, 0.0, 0.0, 0.1, 0.1, 0.1],
        ],
        dtype=float,
    )
    vec_out = _score_snippets_from_vectors("ck1", cands, 2, specs, vecs, anchors, max_snippets=5)
    assert vec_out["candidate_count"] == 2
    assert len(vec_out["snippets"]) >= 1
