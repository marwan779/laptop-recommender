"""Repository for approved community-contributed laptop pros and cons."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community_pro_con import LaptopCommunityProCon
from app.models.laptop import LaptopConfiguration

logger = logging.getLogger("catalog.repository.community_pros_cons")


class CommunityProConRepository:
    """Data access layer for ``laptop_community_pros_cons``."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add_if_not_exists(
        self,
        *,
        canonical_id: str,
        point_type: str,
        text_en: str,
        text_ar: str,
        source_suggestion_id: str,
    ) -> bool:
        """Persist an approved community pro/con idempotently by ``source_suggestion_id``.

        Returns ``True`` if inserted, ``False`` if duplicate or laptop not found.
        """
        existing = await self.session.execute(
            select(LaptopCommunityProCon.id).where(
                LaptopCommunityProCon.source_suggestion_id == source_suggestion_id
            )
        )
        if existing.scalar_one_or_none() is not None:
            logger.info(
                "Community pro/con [suggestion_id=%s] already exists. Skipping duplicate.",
                source_suggestion_id,
            )
            return False

        laptop_id = (
            await self.session.execute(
                select(LaptopConfiguration.id).where(
                    LaptopConfiguration.canonical_id == canonical_id
                )
            )
        ).scalar_one_or_none()
        if laptop_id is None:
            logger.warning(
                "Laptop [canonical_id=%s] not found for community pro/con [suggestion_id=%s].",
                canonical_id,
                source_suggestion_id,
            )
            return False

        entry = LaptopCommunityProCon(
            laptop_configuration_id=laptop_id,
            point_type=point_type.strip().upper(),
            text_en=text_en.strip(),
            text_ar=text_ar.strip(),
            source_suggestion_id=source_suggestion_id.strip(),
        )
        self.session.add(entry)
        await self.session.flush()
        return True
