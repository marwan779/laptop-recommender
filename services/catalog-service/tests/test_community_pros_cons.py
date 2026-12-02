"""Unit tests for isolated community pros/cons merge, repository, and RabbitMQ consumer."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

import pytest

from app.common.review_text import merge_community_pros_cons
from app.repositories.community_pro_con_repository import CommunityProConRepository
from app.schemas.events import CommunityProConApprovedEvent, CommunityProConApprovedPayload
from app.services.messaging_consumer import CatalogMessageConsumer


def test_merge_community_pros_cons_appends_community_postfix() -> None:
    ai_pros_en = ["Quiet fans under light load"]
    ai_pros_ar = ["مراوح هادئة مع الاستخدام الخفيف"]
    ai_cons_en = ["Average webcam"]
    ai_cons_ar = ["كاميرا ويب متوسطة"]

    community = [
        SimpleNamespace(
            point_type="PRO",
            text_en="Solid hinge after 6 months of daily use",
            text_ar="مفصلة متينة بعد 6 أشهر من الاستخدام اليومي",
        ),
        SimpleNamespace(
            point_type="CON",
            text_en="Runs warm on lap during gaming [Community]",
            text_ar="يسخن عند اللعب [Community]",
        ),
    ]

    pros_en, pros_ar, cons_en, cons_ar = merge_community_pros_cons(
        ai_pros_en, ai_pros_ar, ai_cons_en, ai_cons_ar, community
    )

    assert pros_en == [
        "Quiet fans under light load",
        "Solid hinge after 6 months of daily use [Community]",
    ]
    assert pros_ar == [
        "مراوح هادئة مع الاستخدام الخفيف",
        "مفصلة متينة بعد 6 أشهر من الاستخدام اليومي [Community]",
    ]
    assert cons_en == [
        "Average webcam",
        "Runs warm on lap during gaming [Community]",
    ]
    assert cons_ar == [
        "كاميرا ويب متوسطة",
        "يسخن عند اللعب [Community]",
    ]
    # Ensure AI input lists were not mutated
    assert len(ai_pros_en) == 1
    assert len(ai_cons_en) == 1


@pytest.mark.asyncio
async def test_community_pro_con_repository_skips_duplicates() -> None:
    session = AsyncMock()
    dup_res = MagicMock()
    dup_res.scalar_one_or_none.return_value = uuid.uuid4()
    session.execute = AsyncMock(return_value=dup_res)
    session.add = MagicMock()

    repo = CommunityProConRepository(session)
    inserted = await repo.add_if_not_exists(
        canonical_id="lenovo-loq-15",
        point_type="PRO",
        text_en="Great battery life",
        text_ar="بطارية ممتازة",
        source_suggestion_id="sug-1",
    )

    assert inserted is False
    session.add.assert_not_called()


@pytest.mark.asyncio
async def test_community_pro_con_repository_inserts_when_new() -> None:
    session = AsyncMock()
    not_found_res = MagicMock()
    not_found_res.scalar_one_or_none.return_value = None
    laptop_res = MagicMock()
    laptop_res.scalar_one_or_none.return_value = uuid.uuid4()
    session.execute = AsyncMock(side_effect=[not_found_res, laptop_res])
    session.add = MagicMock()
    session.flush = AsyncMock()

    repo = CommunityProConRepository(session)
    inserted = await repo.add_if_not_exists(
        canonical_id="lenovo-loq-15",
        point_type="con",
        text_en="Heavy charger",
        text_ar="شاحن ثقيل",
        source_suggestion_id="sug-2",
    )

    assert inserted is True
    session.add.assert_called_once()
    added_obj = session.add.call_args.args[0]
    assert added_obj.point_type == "CON"
    assert added_obj.text_en == "Heavy charger"
    assert added_obj.text_ar == "شاحن ثقيل"
    assert added_obj.source_suggestion_id == "sug-2"


@pytest.mark.asyncio
async def test_consumer_handles_community_pro_con_approved_event() -> None:
    session = AsyncMock()

    class _SessionCM:
        async def __aenter__(self):
            return session

        async def __aexit__(self, exc_type, exc_val, exc_tb):
            return None

    broker = MagicMock()
    cache = AsyncMock()
    consumer = CatalogMessageConsumer(
        broker=broker,
        session_factory=lambda: _SessionCM(),
        cache=cache,
    )

    event = CommunityProConApprovedEvent(
        payload=CommunityProConApprovedPayload(
            suggestion_id="sug-123",
            canonical_id="lenovo-loq-15",
            point_type="PRO",
            text_en="Solid hinge",
            text_ar="مفصلة متينة",
        )
    )

    with (
        patch.object(consumer, "_claim_inbox", new=AsyncMock(return_value=True)),
        patch(
            "app.services.messaging_consumer.CommunityProConRepository.add_if_not_exists",
            new=AsyncMock(return_value=True),
        ) as mock_add,
        patch.object(consumer, "_invalidate_catalog_caches", new=AsyncMock()) as mock_invalidate,
    ):
        await consumer.handle_community_pro_con_approved_event(event.model_dump())

    mock_add.assert_awaited_once_with(
        canonical_id="lenovo-loq-15",
        point_type="PRO",
        text_en="Solid hinge",
        text_ar="مفصلة متينة",
        source_suggestion_id="sug-123",
    )
    session.commit.assert_awaited_once()
    mock_invalidate.assert_awaited_once()
