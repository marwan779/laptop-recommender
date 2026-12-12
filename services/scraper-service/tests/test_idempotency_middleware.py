"""Unit tests for scraper-service IdempotencyMiddleware."""

from __future__ import annotations

import json

import pytest
from fastapi import FastAPI, Response
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel

from app.api.middlewares import APIKeyAuthMiddleware, IdempotencyMiddleware
from app.common.cache import InMemoryCacheProvider
from app.core.security_config import SecuritySettings
from app.main import app as scraper_app


class ScrapeBody(BaseModel):
    store: str


def _build_test_app(
    cache: InMemoryCacheProvider | None,
    require_api_key: bool = False,
) -> tuple[FastAPI, dict[str, int]]:
    test_app = FastAPI()
    test_app.state.cache = cache

    test_app.add_middleware(IdempotencyMiddleware, service_name="scraper")
    test_app.add_middleware(
        APIKeyAuthMiddleware,
        settings_provider=lambda: SecuritySettings(
            scraper_api_key="scraper-secret",
            require_api_key=require_api_key,
        ),
    )

    counters = {"get": 0, "post": 0, "error": 0, "exc": 0}

    @test_app.get("/health")
    async def health():
        counters["get"] += 1
        return {"status": "ok", "count": counters["get"]}

    @test_app.post("/scrape", status_code=202)
    async def scrape(body: ScrapeBody):
        counters["post"] += 1
        return Response(
            content=json.dumps({"store": body.store, "exec": counters["post"]}),
            status_code=202,
            media_type="application/json",
            headers={"Location": f"/jobs/{counters['post']}"},
        )

    @test_app.post("/fail-500")
    async def fail_500():
        counters["error"] += 1
        if counters["error"] == 1:
            return Response(content='{"error":"boom"}', status_code=500, media_type="application/json")
        return {"recovered": True, "exec": counters["error"]}

    @test_app.post("/raise-exc")
    async def raise_exc():
        counters["exc"] += 1
        if counters["exc"] == 1:
            raise RuntimeError("transient crash")
        return {"recovered": True, "exec": counters["exc"]}

    return test_app, counters


def test_scraper_app_registers_idempotency_after_api_key_auth():
    middleware_classes = [m.cls for m in scraper_app.user_middleware]
    assert IdempotencyMiddleware in middleware_classes
    assert APIKeyAuthMiddleware in middleware_classes
    assert middleware_classes.index(APIKeyAuthMiddleware) < middleware_classes.index(IdempotencyMiddleware)


@pytest.mark.anyio
async def test_unauthenticated_request_rejected_before_idempotency():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache, require_api_key=True)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        unauth = await client.post("/scrape", json={"store": "sigma"}, headers={"Idempotency-Key": "k-auth"})
        assert unauth.status_code == 401
        assert counters["post"] == 0

        auth = await client.post(
            "/scrape",
            json={"store": "sigma"},
            headers={"Idempotency-Key": "k-auth", "X-API-Key": "scraper-secret"},
        )
        assert auth.status_code == 202
        assert auth.json()["exec"] == 1


@pytest.mark.anyio
async def test_get_and_missing_header_pass_through():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        g1 = await client.get("/health", headers={"Idempotency-Key": "k-get"})
        g2 = await client.get("/health", headers={"Idempotency-Key": "k-get"})
        assert g1.json()["count"] == 1
        assert g2.json()["count"] == 2

        p1 = await client.post("/scrape", json={"store": "a"})
        p2 = await client.post("/scrape", json={"store": "a"})
        assert p1.json()["exec"] == 1
        assert p2.json()["exec"] == 2
        assert counters["post"] == 2


@pytest.mark.anyio
async def test_invalid_key_400_replay_and_mismatch_422():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        bad = await client.post("/scrape", json={"store": "a"}, headers={"Idempotency-Key": "bad\nkey"})
        assert bad.status_code == 400

        first = await client.post("/scrape", json={"store": "btech"}, headers={"Idempotency-Key": "k-1"})
        assert first.status_code == 202
        assert first.headers.get("Location") == "/jobs/1"
        assert first.json() == {"store": "btech", "exec": 1}

        replay = await client.post("/scrape", json={"store": "btech"}, headers={"Idempotency-Key": "k-1"})
        assert replay.status_code == 202
        assert replay.headers.get("Idempotency-Replayed") == "true"
        assert replay.headers.get("Location") == "/jobs/1"
        assert replay.json() == {"store": "btech", "exec": 1}
        assert counters["post"] == 1

        mismatch = await client.post("/scrape", json={"store": "compumarts"}, headers={"Idempotency-Key": "k-1"})
        assert mismatch.status_code == 422


@pytest.mark.anyio
async def test_in_progress_409_and_5xx_or_exception_retry():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, _ = _build_test_app(cache)

    from app.api.middlewares.idempotency import _build_storage_key, _compute_request_hash

    body = b'{"store":"busy"}'
    req_hash = _compute_request_hash("POST", "/scrape", "", body)
    storage_key = _build_storage_key("scraper", "anon", "POST", "/scrape", "k-busy")
    await cache.set_nx(
        storage_key,
        json.dumps({"state": "in_progress", "request_hash": req_hash}).encode("utf-8"),
        ttl_seconds=60,
    )

    async with AsyncClient(
        transport=ASGITransport(app=test_app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        busy = await client.post(
            "/scrape",
            content=body,
            headers={"Idempotency-Key": "k-busy", "Content-Type": "application/json"},
        )
        assert busy.status_code == 409
        assert busy.headers.get("Retry-After") == "1"

        r500 = await client.post("/fail-500", headers={"Idempotency-Key": "k-500"})
        assert r500.status_code == 500
        retry_ok = await client.post("/fail-500", headers={"Idempotency-Key": "k-500"})
        assert retry_ok.status_code == 200
        assert retry_ok.json() == {"recovered": True, "exec": 2}

        rexc = await client.post("/raise-exc", headers={"Idempotency-Key": "k-exc"})
        assert rexc.status_code == 500
        retry_exc_ok = await client.post("/raise-exc", headers={"Idempotency-Key": "k-exc"})
        assert retry_exc_ok.status_code == 200
        assert retry_exc_ok.json() == {"recovered": True, "exec": 2}
