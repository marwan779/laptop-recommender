"""HTTP Idempotency-Key middleware for mutating endpoints."""

from __future__ import annotations

import base64
import hashlib
import json
from typing import Any

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from app.common.cache.provider import ICacheProvider
from app.common.logger import get_logger

logger = get_logger("ai_recommender.api.idempotency")

IDEMPOTENT_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
MAX_KEY_LENGTH = 255
MAX_BODY_BYTES = 1_048_576  # 1 MiB
LOCK_TTL_SECONDS = 60
RESULT_TTL_SECONDS = 86_400


def _is_invalid_key(raw_key: str) -> bool:
    """Return True if a non-empty Idempotency-Key violates length or control-char rules."""
    stripped = raw_key.strip()
    if not stripped or len(stripped) > MAX_KEY_LENGTH:
        return True
    return any(ord(ch) < 32 or ord(ch) == 127 for ch in raw_key)


def _extract_actor_scope(request: Request) -> str:
    """Derive a non-reversible actor scope from Authorization or X-API-Key headers."""
    auth = request.headers.get("Authorization")
    if auth:
        return hashlib.sha256(f"auth:{auth}".encode("utf-8")).hexdigest()[:16]
    api_key = request.headers.get("X-API-Key")
    if api_key:
        return hashlib.sha256(f"apikey:{api_key}".encode("utf-8")).hexdigest()[:16]
    return "anon"


def _compute_request_hash(method: str, normalized_path: str, query: str, raw_body: bytes) -> str:
    """Compute SHA-256 fingerprint of method, normalized path, query string, and body."""
    prefix = f"{method}:{normalized_path}?{query}:".encode("utf-8")
    return hashlib.sha256(prefix + raw_body).hexdigest()


def _build_storage_key(
    service_name: str,
    actor_scope: str,
    method: str,
    normalized_path: str,
    idempotency_key: str,
) -> str:
    """Build actor- and route-scoped cache key for an Idempotency-Key."""
    key_digest = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
    return f"idempotency:{service_name}:{actor_scope}:{method}:{normalized_path}:{key_digest}"


async def _buffer_response(response: Response) -> bytes:
    """Consume and return the full body bytes of a Starlette/FastAPI response."""
    chunks: list[bytes] = []
    async for chunk in response.body_iterator:
        chunks.append(chunk if isinstance(chunk, bytes) else chunk.encode("utf-8"))
    return b"".join(chunks)


def _replay_response(stored: dict[str, Any], idempotency_key: str) -> Response:
    """Reconstruct an HTTP response from a completed idempotency record."""
    body = base64.b64decode(stored["body_b64"])
    headers = dict(stored.get("headers") or {})
    headers["Idempotency-Replayed"] = "true"
    headers["Idempotency-Key"] = idempotency_key
    return Response(
        content=body,
        status_code=int(stored["status_code"]),
        headers=headers,
        media_type=stored.get("media_type"),
    )


class IdempotencyMiddleware(BaseHTTPMiddleware):
    """Enforces HTTP idempotency for mutating requests carrying `Idempotency-Key`."""

    def __init__(
        self,
        app,
        cache_provider: ICacheProvider | None = None,
        service_name: str = "ai-recommender",
    ) -> None:
        super().__init__(app)
        self.cache_provider = cache_provider
        self.service_name = service_name

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        method = request.method.upper()
        if method not in IDEMPOTENT_METHODS:
            return await call_next(request)

        raw_key = request.headers.get("Idempotency-Key")
        if raw_key is None or raw_key == "":
            return await call_next(request)

        if _is_invalid_key(raw_key):
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid Idempotency-Key header."},
            )

        idempotency_key = raw_key.strip()
        cache: ICacheProvider | None = getattr(request.app.state, "cache", None) or self.cache_provider
        if cache is None:
            return await call_next(request)

        raw_body = await request.body()
        if len(raw_body) > MAX_BODY_BYTES:
            return await call_next(request)

        normalized_path = request.url.path.rstrip("/") or "/"
        actor_scope = _extract_actor_scope(request)
        request_hash = _compute_request_hash(method, normalized_path, request.url.query, raw_body)
        storage_key = _build_storage_key(
            self.service_name, actor_scope, method, normalized_path, idempotency_key
        )

        lock_payload = json.dumps({"state": "in_progress", "request_hash": request_hash}).encode("utf-8")
        claimed = await cache.set_nx(storage_key, lock_payload, ttl_seconds=LOCK_TTL_SECONDS)

        if not claimed:
            return await self._handle_existing(cache, storage_key, request_hash, idempotency_key, request, call_next)

        try:
            response = await call_next(request)
        except Exception:
            await cache.delete(storage_key)
            raise

        if response.status_code >= 500:
            await cache.delete(storage_key)
            return response

        response_bytes = await _buffer_response(response)
        preserved_headers: dict[str, str] = {}
        for header_name in ("content-type", "location"):
            val = response.headers.get(header_name)
            if val:
                preserved_headers[header_name] = val

        record = {
            "state": "completed",
            "request_hash": request_hash,
            "status_code": response.status_code,
            "media_type": response.media_type,
            "body_b64": base64.b64encode(response_bytes).decode("ascii"),
            "headers": preserved_headers,
        }
        await cache.set(storage_key, json.dumps(record).encode("utf-8"), ttl_seconds=RESULT_TTL_SECONDS)

        out_headers = dict(response.headers)
        out_headers["Idempotency-Key"] = idempotency_key
        return Response(
            content=response_bytes,
            status_code=response.status_code,
            headers=out_headers,
            media_type=response.media_type,
        )

    async def _handle_existing(
        self,
        cache: ICacheProvider,
        storage_key: str,
        request_hash: str,
        idempotency_key: str,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        raw_record = await cache.get(storage_key)
        if raw_record is None:
            return await call_next(request)

        try:
            stored = json.loads(raw_record.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            logger.warning("Corrupt idempotency record for key '%s'; failing open.", storage_key)
            return await call_next(request)

        if stored.get("request_hash") != request_hash:
            return JSONResponse(
                status_code=422,
                content={"detail": "Idempotency-Key already used with a different request payload."},
            )

        if stored.get("state") == "in_progress":
            return JSONResponse(
                status_code=409,
                content={"detail": "A request with this Idempotency-Key is currently in progress."},
                headers={"Retry-After": "1"},
            )

        if stored.get("state") == "completed":
            try:
                return _replay_response(stored, idempotency_key)
            except (KeyError, ValueError, TypeError):
                logger.warning("Malformed completed idempotency record '%s'; failing open.", storage_key)
                return await call_next(request)

        return await call_next(request)
