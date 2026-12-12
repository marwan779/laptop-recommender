"""HTTP middleware package for `ai-recommender-service` (one middleware class per module)."""

from app.api.middlewares.api_key_auth import APIKeyAuthMiddleware, DEFAULT_PUBLIC_PATHS
from app.api.middlewares.idempotency import IdempotencyMiddleware

__all__ = ["APIKeyAuthMiddleware", "DEFAULT_PUBLIC_PATHS", "IdempotencyMiddleware"]
