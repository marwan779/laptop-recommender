"""Community-contributed laptop pros and cons ORM model."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING
import uuid

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, utcnow

if TYPE_CHECKING:
    from app.models.laptop import LaptopConfiguration


class LaptopCommunityProCon(Base):
    """Approved community-submitted pro or con isolated from AI review overwrites."""

    __tablename__ = "laptop_community_pros_cons"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    laptop_configuration_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("laptop_configuration.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    point_type: Mapped[str] = mapped_column(String(10), nullable=False)  # "PRO" or "CON"
    text_en: Mapped[str] = mapped_column(Text, nullable=False)
    text_ar: Mapped[str] = mapped_column(Text, nullable=False)
    source_suggestion_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    configuration: Mapped["LaptopConfiguration"] = relationship(
        "LaptopConfiguration",
        back_populates="community_pros_cons",
    )


__all__ = ["LaptopCommunityProCon"]
