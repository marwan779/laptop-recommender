"""FastAPI dependency enforcing Admin authentication (Bearer JWT or X-API-Key)."""

from __future__ import annotations

from fastapi import Header, HTTPException, Request

from app.common.logger import get_logger
from app.core.config import settings
from app.domain.security.admin_auth import AdminAuthError, verify_admin_credentials

logger = get_logger("catalog.api.admin_auth")


async def require_admin(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> str:
    """Reject unauthenticated or non-Admin callers and return the authenticated actor id."""
    try:
        actor = verify_admin_credentials(
            authorization=authorization,
            x_api_key=x_api_key,
            require_admin_auth=settings.require_admin_auth,
            admin_api_key=settings.admin_api_key,
            jwt_secret_key=settings.jwt_secret_key,
            jwt_issuer=settings.jwt_issuer,
            jwt_audience=settings.jwt_audience,
        )
        request.state.admin_actor = actor
        return actor
    except AdminAuthError as exc:
        logger.warning(
            "Admin auth rejected on %s (status=%d): %s",
            request.url.path,
            exc.status_code,
            exc.detail,
        )
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        raise HTTPException(status_code=exc.status_code, detail=exc.detail, headers=headers) from exc
