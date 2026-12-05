"""Security tests for SEC-010: Admin auth & path confinement on /api/v1/scraping/*."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.database import get_db
from app.domain.security.admin_auth import (
    AdminAuthError,
    resolve_confined_data_path,
    validate_reviews_s3_key,
    verify_admin_credentials,
    verify_hs256_admin_jwt,
)
from app.main import app


def _make_hs256_jwt(
    payload: dict,
    secret: str,
    *,
    header: dict | None = None,
) -> str:
    hdr = header or {"alg": "HS256", "typ": "JWT"}

    def _enc(obj: dict) -> str:
        raw = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")

    h_b64 = _enc(hdr)
    p_b64 = _enc(payload)
    sig = hmac.new(secret.encode("utf-8"), f"{h_b64}.{p_b64}".encode("ascii"), hashlib.sha256).digest()
    s_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{h_b64}.{p_b64}.{s_b64}"


def _dummy_db():
    async def _gen():
        yield object()

    return _gen


def test_domain_verify_hs256_admin_jwt_and_path_confinement(tmp_path: Path):
    secret = "test-jwt-secret-key-at-least-32-chars"
    now = int(time.time())
    valid_token = _make_hs256_jwt(
        {
            "sub": "admin-1",
            "role": "Admin",
            "iss": "laptop-recommender-users",
            "aud": "laptop-recommender-clients",
            "nbf": now,
            "exp": now + 300,
        },
        secret,
    )
    claims = verify_hs256_admin_jwt(
        valid_token,
        secret_key=secret,
        expected_issuer="laptop-recommender-users",
        expected_audience="laptop-recommender-clients",
        now_epoch=now,
    )
    assert claims["sub"] == "admin-1"

    none_alg = _make_hs256_jwt(
        {"sub": "admin-1", "role": "Admin", "exp": now + 300},
        secret,
        header={"alg": "none", "typ": "JWT"},
    )
    with pytest.raises(AdminAuthError) as exc_info:
        verify_hs256_admin_jwt(
            none_alg,
            secret_key=secret,
            expected_issuer="",
            expected_audience="",
            now_epoch=now,
        )
    assert exc_info.value.status_code == 401

    approved_dir = tmp_path / "data"
    approved_dir.mkdir()
    safe_file = approved_dir / "reviews.json"
    safe_file.write_text("{}", encoding="utf-8")
    assert resolve_confined_data_path("reviews.json", approved_dir) == safe_file.resolve()

    for bad in ("/etc/passwd", "../outside.json", "sub/../../outside.json"):
        with pytest.raises(ValueError):
            resolve_confined_data_path(bad, approved_dir)

    assert validate_reviews_s3_key("reviews/batch_1.json") == "reviews/batch_1.json"
    for bad_s3 in ("../secret.json", "catalogs/a.json", "reviews/../secret.json"):
        with pytest.raises(ValueError):
            validate_reviews_s3_key(bad_s3)

    verify_admin_credentials(
        authorization=f"Bearer {valid_token}",
        x_api_key=None,
        require_admin_auth=True,
        admin_api_key="",
        jwt_secret_key=secret,
        jwt_issuer="laptop-recommender-users",
        jwt_audience="laptop-recommender-clients",
        now_epoch=now,
    )


@pytest.mark.asyncio
async def test_scraping_endpoints_fail_closed_when_unauthenticated(monkeypatch):
    monkeypatch.setattr(settings, "require_admin_auth", True)
    monkeypatch.setattr(settings, "admin_api_key", "super-secret-admin-key")
    monkeypatch.setattr(settings, "jwt_secret_key", "a" * 32)

    app.dependency_overrides[get_db] = _dummy_db()
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            for method, path, body in (
                ("GET", "/api/v1/scraping/pointers", None),
                ("GET", "/api/v1/scraping/logs", None),
                ("POST", "/api/v1/scraping/trigger", {"store_key": "sigma"}),
                ("POST", "/api/v1/scraping/reviews/trigger", {"force_all": False}),
                ("POST", "/api/v1/scraping/reviews/ingest", {"source_path": "/etc/passwd", "from_s3": False}),
            ):
                resp = await client.request(method, path, json=body)
                assert resp.status_code == 401, f"Expected 401 on {method} {path}, got {resp.status_code}"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_scraping_endpoints_return_503_when_auth_unconfigured(monkeypatch):
    monkeypatch.setattr(settings, "require_admin_auth", True)
    monkeypatch.setattr(settings, "admin_api_key", "")
    monkeypatch.setattr(settings, "jwt_secret_key", "")

    app.dependency_overrides[get_db] = _dummy_db()
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/api/v1/scraping/pointers")
            assert resp.status_code == 503
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_scraping_endpoints_jwt_role_and_api_key_enforcement(monkeypatch):
    from app.repositories.pointer_repository import StoreScrapingPointerRepository

    async def _empty_pointers(self):
        return []

    monkeypatch.setattr(StoreScrapingPointerRepository, "list_all_ordered", _empty_pointers)

    secret = "test-jwt-secret-key-at-least-32-chars"
    monkeypatch.setattr(settings, "require_admin_auth", True)
    monkeypatch.setattr(settings, "admin_api_key", "valid-admin-key-123")
    monkeypatch.setattr(settings, "jwt_secret_key", secret)
    monkeypatch.setattr(settings, "jwt_issuer", "laptop-recommender-users")
    monkeypatch.setattr(settings, "jwt_audience", "laptop-recommender-clients")

    now = int(time.time())
    user_token = _make_hs256_jwt(
        {
            "sub": "user-1",
            "http://schemas.microsoft.com/ws/2008/06/identity/claims/role": "User",
            "iss": "laptop-recommender-users",
            "aud": "laptop-recommender-clients",
            "nbf": now,
            "exp": now + 600,
        },
        secret,
    )
    admin_token = _make_hs256_jwt(
        {
            "sub": "admin-1",
            "http://schemas.microsoft.com/ws/2008/06/identity/claims/role": "Admin",
            "iss": "laptop-recommender-users",
            "aud": "laptop-recommender-clients",
            "nbf": now,
            "exp": now + 600,
        },
        secret,
    )
    expired_token = _make_hs256_jwt(
        {
            "sub": "admin-1",
            "role": "Admin",
            "iss": "laptop-recommender-users",
            "aud": "laptop-recommender-clients",
            "exp": now - 120,
        },
        secret,
    )

    app.dependency_overrides[get_db] = _dummy_db()
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            r_user = await client.get(
                "/api/v1/scraping/pointers",
                headers={"Authorization": f"Bearer {user_token}"},
            )
            assert r_user.status_code == 403

            r_expired = await client.get(
                "/api/v1/scraping/pointers",
                headers={"Authorization": f"Bearer {expired_token}"},
            )
            assert r_expired.status_code == 401

            r_bad_key = await client.get(
                "/api/v1/scraping/pointers",
                headers={"X-API-Key": "wrong-key"},
            )
            assert r_bad_key.status_code == 401

            r_admin = await client.get(
                "/api/v1/scraping/pointers",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert r_admin.status_code == 200

            r_key = await client.get(
                "/api/v1/scraping/pointers",
                headers={"X-API-Key": "valid-admin-key-123"},
            )
            assert r_key.status_code == 200
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_ingest_reviews_blocks_path_traversal_and_unsafe_s3_keys(monkeypatch):
    monkeypatch.setattr(settings, "require_admin_auth", True)
    monkeypatch.setattr(settings, "admin_api_key", "valid-admin-key-123")

    app.dependency_overrides[get_db] = _dummy_db()
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            for bad_path in ("/etc/passwd", "../../etc/passwd", "../secrets.json"):
                resp = await client.post(
                    "/api/v1/scraping/reviews/ingest",
                    headers={"X-API-Key": "valid-admin-key-123"},
                    json={"source_path": bad_path, "from_s3": False},
                )
                assert resp.status_code == 400, f"Expected 400 for local path {bad_path}, got {resp.status_code}"

            for bad_s3 in ("../secret.json", "catalogs/catalog_latest.json", "reviews/../../secret.json"):
                resp = await client.post(
                    "/api/v1/scraping/reviews/ingest",
                    headers={"X-API-Key": "valid-admin-key-123"},
                    json={"source_path": bad_s3, "from_s3": True},
                )
                assert resp.status_code == 400, f"Expected 400 for S3 key {bad_s3}, got {resp.status_code}"
    finally:
        app.dependency_overrides.clear()
