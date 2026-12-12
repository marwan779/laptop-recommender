"""Unit tests for catalog-service IdempotencyMiddleware."""

from __future__ import annotations

import json

import pytest
from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel

from app.api.middlewares import IdempotencyMiddleware
from app.common.cache import InMemoryCacheProvider
from app.main import app as catalog_app


class SamplePayload(BaseModel):
    item: str
    count: int = 1


def _build_test_app(cache: InMemoryCacheProvider | None) -> tuple[FastAPI, dict[str, int]]:
    test_app = FastAPI()
    test_app.state.cache = cache
    test_app.add_middleware(IdempotencyMiddleware, service_name="catalog")
    test_app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-API-Key", "Idempotency-Key"],
        expose_headers=["Idempotency-Replayed"],
    )

    counters = {"get": 0, "post": 0, "error": 0, "exc": 0}

    @test_app.get("/items")
    async def list_items():
        counters["get"] += 1
        return {"count": counters["get"]}

    @test_app.post("/items", status_code=201)
    async def create_item(payload: SamplePayload):
        counters["post"] += 1
        return Response(
            content=json.dumps({"item": payload.item, "exec": counters["post"]}),
            status_code=201,
            media_type="application/json",
            headers={"Location": f"/items/{counters['post']}"},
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


def test_catalog_app_registers_idempotency_middleware():
    middleware_classes = [m.cls for m in catalog_app.user_middleware]
    assert IdempotencyMiddleware in middleware_classes


@pytest.mark.asyncio
async def test_get_and_missing_header_pass_through():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        r1 = await client.get("/items", headers={"Idempotency-Key": "k-get"})
        r2 = await client.get("/items", headers={"Idempotency-Key": "k-get"})
        assert r1.json()["count"] == 1
        assert r2.json()["count"] == 2

        p1 = await client.post("/items", json={"item": "a"})
        p2 = await client.post("/items", json={"item": "a"})
        assert p1.json()["exec"] == 1
        assert p2.json()["exec"] == 2
        assert counters["post"] == 2


@pytest.mark.asyncio
async def test_invalid_idempotency_key_returns_400():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, _ = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        too_long = "x" * 256
        r1 = await client.post("/items", json={"item": "a"}, headers={"Idempotency-Key": too_long})
        assert r1.status_code == 400

        r2 = await client.post("/items", json={"item": "a"}, headers={"Idempotency-Key": "bad\x00key"})
        assert r2.status_code == 400


@pytest.mark.asyncio
async def test_post_executes_once_and_replays_cached_response():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        first = await client.post("/items", json={"item": "laptop"}, headers={"Idempotency-Key": "key-1"})
        assert first.status_code == 201
        assert first.headers.get("Idempotency-Key") == "key-1"
        assert first.headers.get("Idempotency-Replayed") is None
        assert first.headers.get("Location") == "/items/1"
        assert first.json() == {"item": "laptop", "exec": 1}

        replay = await client.post("/items", json={"item": "laptop"}, headers={"Idempotency-Key": "key-1"})
        assert replay.status_code == 201
        assert replay.headers.get("Idempotency-Replayed") == "true"
        assert replay.headers.get("Idempotency-Key") == "key-1"
        assert replay.headers.get("Location") == "/items/1"
        assert replay.json() == {"item": "laptop", "exec": 1}
        assert counters["post"] == 1


@pytest.mark.asyncio
async def test_payload_mismatch_returns_422():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, _ = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        first = await client.post("/items", json={"item": "laptop"}, headers={"Idempotency-Key": "key-mismatch"})
        assert first.status_code == 201

        second = await client.post("/items", json={"item": "desktop"}, headers={"Idempotency-Key": "key-mismatch"})
        assert second.status_code == 422


@pytest.mark.asyncio
async def test_in_progress_lock_returns_409_with_retry_after():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    from app.api.middlewares.idempotency import _build_storage_key, _compute_request_hash

    body = b'{"item":"laptop"}'
    req_hash = _compute_request_hash("POST", "/items", "", body)
    storage_key = _build_storage_key("catalog", "anon", "POST", "/items", "key-busy")
    await cache.set_nx(
        storage_key,
        json.dumps({"state": "in_progress", "request_hash": req_hash}).encode("utf-8"),
        ttl_seconds=60,
    )

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        resp = await client.post("/items", content=body, headers={"Idempotency-Key": "key-busy", "Content-Type": "application/json"})
        assert resp.status_code == 409
        assert resp.headers.get("Retry-After") == "1"
        assert counters["post"] == 0


@pytest.mark.asyncio
async def test_5xx_and_exception_release_lock_for_retry():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, _ = _build_test_app(cache)

    async with AsyncClient(
        transport=ASGITransport(app=test_app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        r500 = await client.post("/fail-500", headers={"Idempotency-Key": "key-500"})
        assert r500.status_code == 500
        retry_ok = await client.post("/fail-500", headers={"Idempotency-Key": "key-500"})
        assert retry_ok.status_code == 200
        assert retry_ok.json() == {"recovered": True, "exec": 2}

        rexc = await client.post("/raise-exc", headers={"Idempotency-Key": "key-exc"})
        assert rexc.status_code == 500
        retry_exc_ok = await client.post("/raise-exc", headers={"Idempotency-Key": "key-exc"})
        assert retry_exc_ok.status_code == 200
        assert retry_exc_ok.json() == {"recovered": True, "exec": 2}


@pytest.mark.asyncio
async def test_actor_isolation_scopes_keys_by_credentials():
    cache = InMemoryCacheProvider()
    await cache.connect()
    test_app, counters = _build_test_app(cache)

    async with AsyncClient(transport=ASGITransport(app=test_app), base_url="http://test") as client:
        r1 = await client.post(
            "/items",
            json={"item": "laptop"},
            headers={"Idempotency-Key": "shared-key", "Authorization": "Bearer user-a"},
        )
        r2 = await client.post(
            "/items",
            json={"item": "laptop"},
            headers={"Idempotency-Key": "shared-key", "Authorization": "Bearer user-b"},
        )
        assert r1.json()["exec"] == 1
        assert r2.json()["exec"] == 2
        assert r2.headers.get("Idempotency-Replayed") is None
        assert counters["post"] == 2
