"""Pure domain helpers for short-lived HMAC-signed recommendation request tokens."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time

DEFAULT_TOKEN_TTL_SECONDS = 900  # 15 minutes


def issue_recommend_token(
    secret: str,
    *,
    now_epoch: int | None = None,
    nonce: str | None = None,
) -> str:
    """Issue a signed `<issued_at>:<nonce>:<hmac_hex>` token."""
    issued_at = int(time.time()) if now_epoch is None else int(now_epoch)
    raw_nonce = nonce or secrets.token_urlsafe(16)
    payload = f"{issued_at}:{raw_nonce}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}:{sig}"


def verify_recommend_token(
    token: str | None,
    secret: str,
    *,
    ttl_seconds: int = DEFAULT_TOKEN_TTL_SECONDS,
    now_epoch: int | None = None,
) -> bool:
    """Return True when `token` has a valid HMAC signature and has not expired."""
    if not token or not secret:
        return False
    parts = token.strip().split(":")
    if len(parts) != 3:
        return False
    issued_str, raw_nonce, provided_sig = parts
    if not raw_nonce or not provided_sig:
        return False
    try:
        issued_at = int(issued_str)
    except ValueError:
        return False

    current = int(time.time()) if now_epoch is None else int(now_epoch)
    if issued_at > current + 60:  # reject future-dated tokens beyond 60s clock skew
        return False
    if current - issued_at > ttl_seconds:
        return False

    payload = f"{issued_at}:{raw_nonce}"
    expected_sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(provided_sig, expected_sig)
