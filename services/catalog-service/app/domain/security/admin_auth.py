"""Pure domain logic for Admin JWT (HS256), Admin X-API-Key, and safe path validation.

Zero external framework, database, or network dependencies (Clean Architecture Domain).
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import time
from pathlib import Path, PurePosixPath
from typing import Any

DEFAULT_CLOCK_SKEW_SECONDS = 30
_ROLE_CLAIM_KEYS: tuple[str, ...] = (
    "role",
    "roles",
    "http://schemas.microsoft.com/ws/2008/06/identity/claims/role",
)


class AdminAuthError(Exception):
    """Raised when admin authentication fails or is misconfigured."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _b64url_decode(segment: str) -> bytes:
    padded = segment + "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def verify_hs256_admin_jwt(
    token: str,
    *,
    secret_key: str,
    expected_issuer: str,
    expected_audience: str,
    now_epoch: int | None = None,
    clock_skew_seconds: int = DEFAULT_CLOCK_SKEW_SECONDS,
) -> dict[str, Any]:
    """Verify an HS256 JWT issued by users-service and assert the Admin role."""
    parts = token.strip().split(".")
    if len(parts) != 3:
        raise AdminAuthError(401, "Malformed bearer token.")

    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        provided_sig = _b64url_decode(sig_b64)
    except (binascii.Error, UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        raise AdminAuthError(401, "Invalid bearer token encoding.") from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise AdminAuthError(401, "Unsupported token algorithm.")
    if not isinstance(payload, dict):
        raise AdminAuthError(401, "Invalid token payload.")

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise AdminAuthError(401, "Invalid bearer token signature.")

    current = int(time.time()) if now_epoch is None else int(now_epoch)
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool):
        raise AdminAuthError(401, "Bearer token is missing expiration.")
    if current > int(exp) + clock_skew_seconds:
        raise AdminAuthError(401, "Bearer token has expired.")

    nbf = payload.get("nbf")
    if nbf is not None:
        if not isinstance(nbf, (int, float)) or isinstance(nbf, bool):
            raise AdminAuthError(401, "Invalid token nbf claim.")
        if current + clock_skew_seconds < int(nbf):
            raise AdminAuthError(401, "Bearer token is not yet valid.")

    if expected_issuer and payload.get("iss") != expected_issuer:
        raise AdminAuthError(401, "Invalid token issuer.")

    if expected_audience:
        aud = payload.get("aud")
        aud_list = aud if isinstance(aud, list) else [aud]
        if expected_audience not in aud_list:
            raise AdminAuthError(401, "Invalid token audience.")

    roles: list[str] = []
    for key in _ROLE_CLAIM_KEYS:
        val = payload.get(key)
        if isinstance(val, str):
            roles.append(val.strip().lower())
        elif isinstance(val, list):
            roles.extend(str(v).strip().lower() for v in val if v is not None)

    if "admin" not in roles:
        raise AdminAuthError(403, "Admin role is required.")

    return payload


def verify_admin_credentials(
    *,
    authorization: str | None,
    x_api_key: str | None,
    require_admin_auth: bool,
    admin_api_key: str,
    jwt_secret_key: str,
    jwt_issuer: str,
    jwt_audience: str,
    now_epoch: int | None = None,
) -> str:
    """Authenticate an admin caller via X-API-Key or users-service Admin Bearer JWT and return actor id."""
    if not require_admin_auth:
        return "DEV_BYPASS"

    clean_api_key = admin_api_key.strip()
    clean_jwt_secret = jwt_secret_key.strip()
    if not clean_api_key and not clean_jwt_secret:
        raise AdminAuthError(503, "Admin authentication is not configured.")

    if x_api_key and x_api_key.strip():
        if not clean_api_key or not hmac.compare_digest(
            x_api_key.strip().encode("utf-8"),
            clean_api_key.encode("utf-8"),
        ):
            raise AdminAuthError(401, "Invalid X-API-Key.")
        return "ADMIN_API_KEY"

    if authorization and authorization.strip():
        scheme, _, token = authorization.strip().partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise AdminAuthError(401, "Invalid Authorization header.")
        if not clean_jwt_secret:
            raise AdminAuthError(503, "JWT verification is not configured.")
        payload = verify_hs256_admin_jwt(
            token,
            secret_key=clean_jwt_secret,
            expected_issuer=jwt_issuer,
            expected_audience=jwt_audience,
            now_epoch=now_epoch,
        )
        return str(payload.get("email") or payload.get("sub") or "ADMIN_JWT")

    raise AdminAuthError(401, "Missing admin credentials (Bearer JWT or X-API-Key).")


def resolve_confined_data_path(source_path: str | Path, approved_dir: Path) -> Path:
    """Resolve `source_path` strictly inside `approved_dir`, rejecting traversal/absolute escapes."""
    raw = str(source_path).strip()
    if not raw:
        raise ValueError("Source path cannot be empty.")

    candidate_input = Path(raw)
    if candidate_input.is_absolute():
        raise ValueError("Absolute source paths are not permitted.")

    base = approved_dir.resolve()
    resolved = (base / candidate_input).resolve()
    if not resolved.is_relative_to(base):
        raise ValueError("Source path escapes the approved data directory.")
    return resolved


def validate_reviews_s3_key(s3_key: str) -> str:
    """Ensure an S3 key stays under the `reviews/` prefix with no traversal segments."""
    clean = s3_key.strip().lstrip("/")
    if not clean or "\\" in clean:
        raise ValueError("Invalid S3 object key.")
    parts = PurePosixPath(clean).parts
    if any(part in ("..", ".", "") for part in parts):
        raise ValueError("S3 object key contains invalid path segments.")
    if parts[0] != "reviews":
        raise ValueError("S3 object key must reside under the 'reviews/' prefix.")
    return clean
