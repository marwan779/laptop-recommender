from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings
from app.main import app
from app.repositories.seeder import CatalogSeederRepository
from tests.test_catalog_seeder import _build_sample_catalog_item


def pytest_collection_modifyitems(items):
    for item in items:
        if "db_session" in item.fixturenames:
            item.add_marker(pytest.mark.integration)


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provides an isolated database session for testing that automatically rolls back."""
    settings = Settings()
    engine = create_async_engine(settings.async_database_url, poolclass=NullPool)
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        yield session
        await trans.rollback()
    await engine.dispose()


@pytest_asyncio.fixture
async def async_client() -> AsyncGenerator[AsyncClient, None]:
    """Provides an async HTTP client for FastAPI integration testing."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.fixture
def catalog_payload():
    """A small catalog shared by the API and offline fallback tests."""
    records = [
        ("laptop_msi_prestige_9s713q222261", "9S7-13Q222-261", "MSI", "MSI Prestige", 47999),
        ("laptop_asus_vivobook_s14m3407kasf155w", "M3407KA-SF155W", "ASUS", "Vivobook S14", 57000),
        ("fixture_budget_laptop", "BUDGET-TEST", "Lenovo", "IdeaPad", 22000),
    ]
    records += [
        (f"fixture_laptop_{index}", f"FIXTURE-{index}", "Lenovo", f"Legion Fixture {index}", 49000 + index * 1000)
        for index in range(11)
    ]
    laptops = []
    for index, (canonical_id, mpn, brand, model, price) in enumerate(records):
        laptop = _build_sample_catalog_item(canonical_id, mpn=mpn, min_price=price)
        laptop.update(brand=brand, laptop_model=model, title=model, in_stock=True)
        laptop["specs"]["identity"].update(brand=brand, laptop_model=model)
        laptop["specs"]["display"]["panel_type"] = "OLED"
        laptop["derived_metrics"]["topsis_inputs"]["gpu_score"] = 60.0 + index
        laptop["community_reviews"] = {"aspect_scores": {"thermals_score": 65.0 + index}}
        if canonical_id == "fixture_budget_laptop":
            laptop["specs"]["gpu"].update(manufacturer="Intel", model="Iris Xe", integrated=True, vram_gb=0)
        laptops.append(laptop)
    return {"laptops": laptops}


@pytest_asyncio.fixture
async def seeded_db_session(db_session: AsyncSession, catalog_payload, monkeypatch) -> AsyncSession:
    monkeypatch.setattr(app.state, "cache", None, raising=False)
    await CatalogSeederRepository(db_session).upsert_catalog(catalog_payload)
    return db_session
