import logging

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db

logger = logging.getLogger("catalog.api.health")
router = APIRouter(tags=["Health"])


@router.get("/health", status_code=status.HTTP_200_OK)
async def health_check(request: Request, response: Response, session: AsyncSession = Depends(get_db)):
    """Health check endpoint verifying API, database, and broker readiness."""
    try:
        result = await session.execute(text("SELECT 1"))
        db_status = "ok" if result.scalar() == 1 else "degraded"
    except Exception as exc:
        logger.warning("Health check database failure: %s", exc)
        db_status = "unhealthy"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    broker = getattr(request.app.state, "broker", None)
    rabbitmq_connected = bool(broker and broker.is_connected)

    return {
        "status": "ok" if db_status == "ok" else "degraded",
        "database": db_status,
        "rabbitmq_connected": rabbitmq_connected,
    }
