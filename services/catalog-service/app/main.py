
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.errors import setup_exception_handlers
from app.api.middlewares import CorrelationIdMiddleware, IdempotencyMiddleware, ResponseCacheMiddleware
from app.api.routes.catalog import router as catalog_router
from app.api.routes.health import router as health_router
from app.api.routes.recommendations import router as recommendations_router
from app.api.routes.scraping import router as scraping_router
from app.api.routes.share import router as share_router
from app.common.cache import InMemoryCacheProvider, RedisCacheProvider
from app.common.logger import configure_logging, get_logger
from app.common.messaging.rabbitmq import RabbitMQBroker
from app.core.config import settings
from app.core.database import engine
from app.jobs import outbox_relay
from app.services.messaging_consumer import CatalogMessageConsumer
from app.services.price_sync_service import PriceSyncService

# Initialize unified logging subsystem
configure_logging()
logger = get_logger("catalog.main")

# test release 
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Starting %s in %s mode", settings.service_name, settings.environment)

    if settings.ai_recommender_url and not settings.ai_recommender_api_key.strip():
        logger.warning(
            "AI_RECOMMENDER_API_KEY is empty; remote semantic recommendations may "
            "fail authentication until it is populated."
        )

    if settings.scraper_service_url and not settings.scraper_api_key.strip():
        logger.warning(
            "SCRAPER_API_KEY is empty; HTTP triggers to scraper-service may fail authentication until it is populated."
        )

    # 1. Initialize Cache Provider (Redis with graceful fallback to In-Memory)
    redis_cache = RedisCacheProvider()
    await redis_cache.connect()
    if await redis_cache.health_check():
        app.state.cache = redis_cache
    else:
        await redis_cache.close()
        memory_cache = InMemoryCacheProvider()
        await memory_cache.connect()
        app.state.cache = memory_cache
        logger.info("Using InMemoryCacheProvider fallback while Redis is offline.")

    # 2. Initialize RabbitMQ broker & consumer
    broker = RabbitMQBroker()
    consumer = CatalogMessageConsumer(
        broker=broker,
        price_sync_service=PriceSyncService(cache=app.state.cache),
        cache=app.state.cache,
    )
    app.state.broker = broker
    app.state.consumer = consumer

    # Wire broker into outbox_relay singleton
    outbox_relay.broker = broker

    try:
        await broker.connect()
        await consumer.start_listening()
        logger.info("RabbitMQ broker connected and consumers successfully listening.")
    except Exception as exc:
        logger.warning(
            "RabbitMQ broker could not connect on startup (%s). Operating in degraded mode.",
            exc,
        )

    # 3. Start the outbox relay. Scheduled discovery and price-sync jobs run as
    #    standalone Kubernetes CronJob CLI scripts, not as in-process loops.
    outbox_relay.start()

    yield

    logger.info("Shutting down %s: closing background jobs, cache, broker, and database pool", settings.service_name)
    await outbox_relay.stop()

    if getattr(app.state, "cache", None):
        try:
            await app.state.cache.close()
        except Exception as exc:
            logger.warning("Error during cache provider shutdown: %s", exc)

    if getattr(app.state, "broker", None) and app.state.broker.is_connected:
        try:
            await app.state.broker.close()
        except Exception as exc:
            logger.warning("Error during RabbitMQ shutdown: %s", exc)

    await engine.dispose()


app = FastAPI(
    title="Laptop Catalog & Recommendation Service",
    description="Authoritative product catalog, hardware scoring engine, and recommendation API.",
    version="0.2.0",
    lifespan=lifespan,
)

# Exception handlers
setup_exception_handlers(app)

# Middlewares (LIFO execution: CORS -> CorrelationId -> ResponseCache -> Idempotency -> Route)
app.add_middleware(IdempotencyMiddleware)
app.add_middleware(ResponseCacheMiddleware)
app.add_middleware(CorrelationIdMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Recommend-Token", "X-Correlation-ID", "Authorization", "X-API-Key", "Idempotency-Key"],
    expose_headers=["X-Cache", "X-Correlation-ID", "Idempotency-Replayed"],
)

# Register routes
app.include_router(health_router)
app.include_router(scraping_router, prefix=settings.api_prefix)
app.include_router(recommendations_router, prefix=settings.api_prefix)
app.include_router(catalog_router, prefix=settings.api_prefix)
app.include_router(share_router)
app.include_router(share_router, prefix=settings.api_prefix, include_in_schema=False)


@app.get("/", tags=["Root"])
async def root():
    return {
        "service": settings.service_name,
        "environment": settings.environment,
        "status": "ok",
    }
