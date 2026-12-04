import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.common.cursor import InvalidCursorError, decode_cursor, encode_cursor
from app.common.review_text import align_bilingual_lists, merge_community_pros_cons
from app.domain.gpu_power_policy import evaluate_gpu_tgp, inject_gpu_tgp_warning
from app.domain.hardware_warnings import inject_legacy_hardware_cons
from app.domain.pricing import PricingDomainService
from app.models.base import utcnow
from app.models.laptop import LaptopConfiguration
from app.models.metrics import LaptopMetrics
from app.repositories.base import BaseRepository
from app.repositories.review_source_persistence import build_review_sources


@dataclass(frozen=True, slots=True)
class CatalogPage:
    """One cursor-paginated slice of catalog configurations."""

    items: Sequence[LaptopConfiguration]
    total: int
    has_next_page: bool
    has_previous_page: bool
    start_cursor: str | None
    end_cursor: str | None


_REVIEW_ASPECT_KEYS: tuple[str, ...] = (
    "thermals_score",
    "acoustics_score",
    "build_and_hinges_score",
    "keyboard_and_trackpad_score",
    "real_battery_and_reliability_score",
)


def _coerce_str_list(value: Any) -> list[str]:
    """Normalize a persisted or incoming review list into clean strings."""
    if not value:
        return []
    if isinstance(value, str):
        values = value.split(",")
    elif isinstance(value, (list, tuple, set)):
        values = value
    else:
        return []
    return [str(item).strip() for item in values if item is not None and str(item).strip()]


def _coerce_optional_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _coerce_optional_int(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _normalize_review_payload(payload: Any) -> dict[str, Any]:
    """Accept a mapping or DTO, optionally wrapping a ``community_reviews`` block."""
    if hasattr(payload, "model_dump"):
        payload = payload.model_dump()
    if not isinstance(payload, Mapping):
        return {}

    nested = payload.get("community_reviews")
    if isinstance(nested, Mapping):
        return dict(nested)
    return dict(payload)


def to_recommender_dict(laptop: LaptopConfiguration) -> dict[str, Any]:
    """Convert a LaptopConfiguration ORM instance into a domain recommender dictionary."""
    metrics = laptop.metrics
    gpu_legacy = float(metrics.gpu_score) if metrics and metrics.gpu_score is not None else 50.0
    display_legacy = float(metrics.display_score) if metrics and metrics.display_score is not None else 50.0
    mobility_legacy = float(metrics.mobility_score) if metrics and metrics.mobility_score is not None else 50.0
    longevity_legacy = float(metrics.longevity_score) if metrics and metrics.longevity_score is not None else 50.0

    topsis_inputs = {
        "cpu_score": float(metrics.cpu_score) if metrics and metrics.cpu_score is not None else 50.0,
        "gpu_score": gpu_legacy,
        "gpu_compute_score": float(metrics.gpu_compute_score)
        if metrics and metrics.gpu_compute_score is not None
        else gpu_legacy,
        "vram_score": float(metrics.vram_score) if metrics and metrics.vram_score is not None else 15.0,
        "power_therm_score": float(metrics.power_therm_score)
        if metrics and metrics.power_therm_score is not None
        else 50.0,
        "display_score": display_legacy,
        "display_gaming_score": float(metrics.display_gaming_score)
        if metrics and metrics.display_gaming_score is not None
        else display_legacy,
        "display_creator_score": float(metrics.display_creator_score)
        if metrics and metrics.display_creator_score is not None
        else display_legacy,
        "mobility_score": mobility_legacy,
        "battery_score": float(metrics.battery_score)
        if metrics and metrics.battery_score is not None
        else mobility_legacy,
        "portability_score": float(metrics.portability_score)
        if metrics and metrics.portability_score is not None
        else mobility_legacy,
        "longevity_score": longevity_legacy,
        "upgradeability_score": float(metrics.upgradeability_score)
        if metrics and metrics.upgradeability_score is not None
        else longevity_legacy,
        "build_quality_score": float(metrics.build_quality_score)
        if metrics and metrics.build_quality_score is not None
        else longevity_legacy,
        "ergonomics_score": float(metrics.ergonomics_score)
        if metrics and metrics.ergonomics_score is not None
        else 50.0,
        "connectivity_score": float(metrics.connectivity_score)
        if metrics and metrics.connectivity_score is not None
        else 50.0,
        "community_nlp_score": (
            float(metrics.community_nlp_score) if metrics and metrics.community_nlp_score is not None else 56.0
        ),
        "effective_price_egp": (
            float(metrics.effective_price_egp)
            if metrics and metrics.effective_price_egp
            else (float(laptop.min_price_egp) if laptop.min_price_egp else 0.0)
        ),
        "value_score": float(metrics.value_score) if metrics and metrics.value_score is not None else 50.0,
        "in_stock_active": bool(metrics.in_stock_active)
        if metrics and metrics.in_stock_active is not None
        else bool(laptop.in_stock),
    }

    prices_by_store: dict[str, float] = {}
    urls_by_store: dict[str, str] = {}
    formatted_offers: list[dict[str, Any]] = []
    cheapest_store = str(laptop.cheapest_store or "unknown").lower().strip()
    cheapest_offer_url: str | None = None

    if laptop.offers:
        for offer in laptop.offers:
            if offer.store_key and offer.is_valid_price:
                store_k = offer.store_key.lower().strip()
                if offer.price_egp is not None:
                    prices_by_store[store_k] = float(offer.price_egp)
                if offer.product_url:
                    urls_by_store[store_k] = offer.product_url

                is_cheapest = store_k == cheapest_store
                if is_cheapest and offer.product_url and not cheapest_offer_url:
                    cheapest_offer_url = offer.product_url

                formatted_offers.append(
                    {
                        "store_key": store_k,
                        "store_name": offer.store_name or store_k,
                        "price_egp": float(offer.price_egp) if offer.price_egp else 0.0,
                        "product_url": offer.product_url or "",
                        "in_stock": bool(offer.in_stock),
                        "is_cheapest": is_cheapest,
                        "last_checked_at": offer.last_checked_at,
                        "price_updated_at": offer.price_updated_at,
                    }
                )

    if not cheapest_offer_url and urls_by_store:
        cheapest_offer_url = urls_by_store.get(cheapest_store) or next(iter(urls_by_store.values()), None)

    pros_en, pros_ar = align_bilingual_lists(laptop.pros_en, laptop.pros_ar)
    cons_en, cons_ar = align_bilingual_lists(laptop.cons_en, laptop.cons_ar)
    pros_en, pros_ar, cons_en, cons_ar = merge_community_pros_cons(
        pros_en,
        pros_ar,
        cons_en,
        cons_ar,
        getattr(laptop, "community_pros_cons", None),
    )

    gpu_eval = evaluate_gpu_tgp(laptop.gpu_model, bool(laptop.gpu_integrated), laptop.gpu_tdp_w)
    cons_en, cons_ar = inject_gpu_tgp_warning(cons_en, cons_ar, gpu_eval)
    cons_en, cons_ar = inject_legacy_hardware_cons(
        cons_en,
        cons_ar,
        ram_type=laptop.ram_type,
        storage_type=laptop.storage_type,
    )

    return {
        "id": str(laptop.id),
        "canonical_id": laptop.canonical_id,
        "mpn": laptop.mpn,
        "brand": laptop.brand,
        "laptop_family": laptop.laptop_family,
        "laptop_model": laptop.laptop_model,
        "title": laptop.title,
        "thumbnail_url": laptop.thumbnail_url,
        "cheapest_store": laptop.cheapest_store or "unknown",
        "cheapest_offer_url": cheapest_offer_url,
        "available_stores": laptop.available_stores or list(prices_by_store.keys()),
        "prices_by_store": prices_by_store,
        "urls_by_store": urls_by_store,
        "offers": formatted_offers,
        "price_spread_egp": float(laptop.price_spread_egp) if laptop.price_spread_egp else 0.0,
        "specs": {
            "identity": {
                "brand": laptop.brand,
                "laptop_family": laptop.laptop_family,
                "laptop_model": laptop.laptop_model,
                "manufacturer_part_number": laptop.mpn,
            },
            "cpu": {
                "manufacturer": laptop.cpu_manufacturer,
                "line": laptop.cpu_line,
                "model": laptop.cpu_model,
                "full_name": laptop.cpu_full_name,
                "cores": laptop.cpu_cores,
                "threads": laptop.cpu_threads,
                "clock_base_ghz": float(laptop.cpu_base_clock_ghz) if laptop.cpu_base_clock_ghz else None,
                "clock_boost_ghz": float(laptop.cpu_boost_clock_ghz) if laptop.cpu_boost_clock_ghz else None,
            },
            "gpu": {
                "manufacturer": laptop.gpu_manufacturer,
                "model": laptop.gpu_model,
                "integrated": bool(laptop.gpu_integrated),
                "vram_gb": laptop.gpu_vram_gb,
                "tdp_w": laptop.gpu_tdp_w,
                "native_base_max_tgp_w": gpu_eval.native_base_max_w,
                "native_max_tgp_w": gpu_eval.native_max_w,
                "tgp_utilization_pct": gpu_eval.tgp_utilization_pct,
            },
            "memory": {
                "capacity_gb": laptop.ram_capacity_gb,
                "memory_type": laptop.ram_type,
                "speed": laptop.ram_speed_mhz,
                "slot_count": laptop.ram_slot_count,
                "max_supported_gb": laptop.ram_max_supported_gb,
            },
            "storage": {
                "capacity_gb": laptop.storage_capacity_gb,
                "storage_type": laptop.storage_type,
                "slot_count": laptop.storage_slot_count,
            },
            "display": {
                "size_inches": float(laptop.display_size_inches) if laptop.display_size_inches else 15.6,
                "resolution": laptop.display_resolution,
                "panel_type": laptop.display_panel_type,
                "refresh_rate_hz": laptop.display_refresh_rate_hz,
                "color_gamut": laptop.display_color_gamut,
                "touchscreen": bool(laptop.display_touchscreen),
            },
        },
        "derived_metrics": {
            "silicon": {
                "inferred_tgp_w": float(laptop.gpu_tdp_w) if laptop.gpu_tdp_w else None,
            },
            "display": {
                "panel_technology": laptop.display_panel_type,
                "refresh_rate_hz": laptop.display_refresh_rate_hz,
                "color_gamut_tier": laptop.display_color_gamut or (metrics.display_tier if metrics else ""),
            },
            "mobility": {
                "weight_kg": float(laptop.weight_kg) if laptop.weight_kg else 2.0,
                "battery_hours_estimate": (
                    float(metrics.estimated_battery_hours) if metrics and metrics.estimated_battery_hours else 5.0
                ),
            },
            "longevity": {
                "total_m2_slots": laptop.storage_slot_count or 1,
                "max_ram_gb": laptop.ram_max_supported_gb or laptop.ram_capacity_gb,
            },
            "topsis_inputs": topsis_inputs,
            "community_reviews": {
                "community_nlp_score": topsis_inputs["community_nlp_score"],
                "evidence_count": laptop.reviews_evidence_count or 0,
                "pros_en": pros_en,
                "pros_ar": pros_ar,
                "cons_en": cons_en,
                "cons_ar": cons_ar,
                "aspect_scores": {
                    key: (
                        float(getattr(metrics, key))
                        if metrics is not None and getattr(metrics, key, None) is not None
                        else 75.0
                    )
                    for key in _REVIEW_ASPECT_KEYS
                },
            },
        },
    }


class LaptopRepository(BaseRepository[LaptopConfiguration]):
    """Repository handling queries for canonical laptop configurations."""

    def __init__(self, session: AsyncSession):
        super().__init__(LaptopConfiguration, session)

    async def get_by_identifier(self, identifier: str) -> LaptopConfiguration | None:
        """Fetch a laptop configuration by UUID, canonical_id, or mpn with offers and metrics loaded."""
        cleaned_id = identifier.strip()
        parsed_uuid: uuid.UUID | None = None
        try:
            parsed_uuid = uuid.UUID(cleaned_id)
        except (ValueError, AttributeError):
            parsed_uuid = None

        stmt = select(LaptopConfiguration).options(
            selectinload(LaptopConfiguration.offers),
            selectinload(LaptopConfiguration.metrics),
            selectinload(LaptopConfiguration.review_sources),
            selectinload(LaptopConfiguration.community_pros_cons),
        )

        if parsed_uuid:
            stmt = stmt.where(
                (LaptopConfiguration.id == parsed_uuid)
                | (func.lower(LaptopConfiguration.canonical_id) == cleaned_id.lower())
                | (func.lower(LaptopConfiguration.mpn) == cleaned_id.lower())
            )
        else:
            stmt = stmt.where(
                (func.lower(LaptopConfiguration.canonical_id) == cleaned_id.lower())
                | (func.lower(LaptopConfiguration.mpn) == cleaned_id.lower())
            )

        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_metrics_by_laptop_id(self, laptop_id: uuid.UUID) -> LaptopMetrics | None:
        """Fetch the 1:1 hardware metrics row for a canonical laptop configuration."""
        stmt = select(LaptopMetrics).where(LaptopMetrics.laptop_id == laptop_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_canonical_id(self, canonical_id: str) -> LaptopConfiguration | None:
        stmt = (
            select(LaptopConfiguration)
            .where(LaptopConfiguration.canonical_id == canonical_id)
            .options(
                selectinload(LaptopConfiguration.offers),
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.review_sources),
                selectinload(LaptopConfiguration.community_pros_cons),
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_mpn(self, mpn: str) -> LaptopConfiguration | None:
        stmt = (
            select(LaptopConfiguration)
            .where(LaptopConfiguration.mpn == mpn)
            .options(
                selectinload(LaptopConfiguration.offers),
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.review_sources),
                selectinload(LaptopConfiguration.community_pros_cons),
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_configurations(
        self,
        min_price: float | None = None,
        max_price: float | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> Sequence[LaptopConfiguration]:
        stmt = select(LaptopConfiguration).options(
            selectinload(LaptopConfiguration.offers),
            selectinload(LaptopConfiguration.metrics),
            selectinload(LaptopConfiguration.community_pros_cons),
        )

        if min_price is not None:
            stmt = stmt.where(LaptopConfiguration.min_price_egp >= min_price)
        if max_price is not None:
            stmt = stmt.where(LaptopConfiguration.min_price_egp <= max_price)

        stmt = stmt.order_by(LaptopConfiguration.min_price_egp.asc()).offset(offset).limit(limit)
        result = await self.session.execute(stmt)
        return result.scalars().all()

    async def list_and_count_configurations(
        self,
        search: str | None = None,
        min_price: float | None = None,
        max_price: float | None = None,
        brand: str | None = None,
        in_stock_only: bool = True,
        cursor: str | None = None,
        direction: str = "next",
        limit: int = 20,
        min_acoustics_score: float | None = None,
        min_thermals_score: float | None = None,
        min_battery_score: float | None = None,
        min_build_score: float | None = None,
        min_keyboard_score: float | None = None,
        min_cpu_score: float | None = None,
        min_gpu_score: float | None = None,
        min_display_score: float | None = None,
        min_value_score: float | None = None,
    ) -> CatalogPage:
        """Return one keyset-paginated catalog slice plus the total match count.

        Ordering is the deterministic composite ``(min_price_egp, id)``. Fetching
        ``limit + 1`` rows reveals whether another page exists without a second
        page-specific count query.

        All ``min_*_score`` metric gates are optional. When at least one is
        supplied, the query inner-joins ``laptop_metrics`` so laptops without a
        metrics row are excluded (they cannot satisfy a numeric threshold).

        Raises:
            InvalidCursorError: If the supplied cursor token is malformed.
            ValueError: If ``direction`` is not ``"next"`` or ``"prev"``.
        """
        if direction not in ("next", "prev"):
            raise ValueError("direction must be 'next' or 'prev'.")

        filters: list[Any] = []
        if search and search.strip():
            clean_search = search.lower().strip()[:120]
            escaped = clean_search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            term = f"%{escaped}%"
            filters.append(
                or_(
                    func.lower(LaptopConfiguration.title).like(term, escape="\\"),
                    func.lower(LaptopConfiguration.laptop_model).like(term, escape="\\"),
                    func.lower(LaptopConfiguration.laptop_family).like(term, escape="\\"),
                    func.lower(LaptopConfiguration.mpn).like(term, escape="\\"),
                    func.lower(LaptopConfiguration.canonical_id).like(term, escape="\\"),
                    func.lower(LaptopConfiguration.brand).like(term, escape="\\"),
                )
            )
        if min_price is not None:
            filters.append(LaptopConfiguration.min_price_egp >= min_price)
        if max_price is not None:
            filters.append(LaptopConfiguration.min_price_egp <= max_price)
        if brand:
            filters.append(func.lower(LaptopConfiguration.brand) == brand.lower().strip())
        if in_stock_only:
            filters.append(LaptopConfiguration.in_stock.is_(True))
            filters.append(LaptopConfiguration.min_price_egp >= PricingDomainService.MIN_REALISTIC_LAPTOP_PRICE)

        metric_gates: tuple[tuple[Any, float | None], ...] = (
            (LaptopMetrics.acoustics_score, min_acoustics_score),
            (LaptopMetrics.thermals_score, min_thermals_score),
            (LaptopMetrics.real_battery_and_reliability_score, min_battery_score),
            (LaptopMetrics.build_and_hinges_score, min_build_score),
            (LaptopMetrics.keyboard_and_trackpad_score, min_keyboard_score),
            (LaptopMetrics.cpu_score, min_cpu_score),
            (LaptopMetrics.gpu_score, min_gpu_score),
            (LaptopMetrics.display_score, min_display_score),
            (LaptopMetrics.value_score, min_value_score),
        )
        has_metric_gate = False
        for column, threshold in metric_gates:
            if threshold is not None:
                has_metric_gate = True
                filters.append(column >= threshold)

        metrics_join = (LaptopMetrics, LaptopMetrics.laptop_id == LaptopConfiguration.id) if has_metric_gate else None

        count_stmt = select(func.count()).select_from(LaptopConfiguration)
        if metrics_join is not None:
            count_stmt = count_stmt.join(*metrics_join)
        count_stmt = count_stmt.where(*filters)
        total = int((await self.session.execute(count_stmt)).scalar_one() or 0)

        cursor_predicate = None
        if cursor is not None:
            boundary = decode_cursor(cursor)
            try:
                cursor_id = uuid.UUID(boundary.item_id)
            except (ValueError, AttributeError) as exc:
                raise InvalidCursorError("Pagination cursor identifier is not a valid UUID.") from exc

            if direction == "next":
                cursor_predicate = or_(
                    LaptopConfiguration.min_price_egp > boundary.price,
                    ((LaptopConfiguration.min_price_egp == boundary.price) & (LaptopConfiguration.id > cursor_id)),
                )
            else:
                cursor_predicate = or_(
                    LaptopConfiguration.min_price_egp < boundary.price,
                    ((LaptopConfiguration.min_price_egp == boundary.price) & (LaptopConfiguration.id < cursor_id)),
                )

        stmt = select(LaptopConfiguration).options(
            selectinload(LaptopConfiguration.offers),
            selectinload(LaptopConfiguration.metrics),
            selectinload(LaptopConfiguration.community_pros_cons),
        )
        if metrics_join is not None:
            stmt = stmt.join(*metrics_join)

        stmt = stmt.where(*filters)
        if cursor_predicate is not None:
            stmt = stmt.where(cursor_predicate)

        if direction == "next":
            stmt = stmt.order_by(
                LaptopConfiguration.min_price_egp.asc(),
                LaptopConfiguration.id.asc(),
            )
        else:
            stmt = stmt.order_by(
                LaptopConfiguration.min_price_egp.desc(),
                LaptopConfiguration.id.desc(),
            )

        stmt = stmt.limit(limit + 1)
        result = await self.session.execute(stmt)
        rows = list(result.scalars().unique().all())

        has_extra = len(rows) > limit
        page_rows = rows[:limit]
        if direction == "prev":
            # Backward queries fetch nearest preceding rows in DESC order;
            # restore ascending (cheapest-first) display order.
            page_rows.reverse()

        items: Sequence[LaptopConfiguration] = page_rows
        if not items:
            return CatalogPage(
                items=[],
                total=total,
                has_next_page=False,
                has_previous_page=False,
                start_cursor=None,
                end_cursor=None,
            )

        if direction == "next":
            has_next_page = has_extra
            has_previous_page = cursor is not None
        else:
            has_previous_page = has_extra
            has_next_page = cursor is not None

        return CatalogPage(
            items=items,
            total=total,
            has_next_page=has_next_page,
            has_previous_page=has_previous_page,
            start_cursor=encode_cursor(float(items[0].min_price_egp), str(items[0].id)),
            end_cursor=encode_cursor(float(items[-1].min_price_egp), str(items[-1].id)),
        )

    async def list_all_with_offers(self) -> Sequence[LaptopConfiguration]:
        """Fetch every configuration with eager-loaded offers and metrics for review dispatching."""
        stmt = (
            select(LaptopConfiguration)
            .options(
                selectinload(LaptopConfiguration.offers),
                selectinload(LaptopConfiguration.metrics),
            )
            .order_by(LaptopConfiguration.laptop_added_at.asc())
        )
        result = await self.session.execute(stmt)
        return result.scalars().unique().all()

    async def get_candidates_for_recommendation(
        self,
        max_budget_egp: float | None = None,
        brand_filter: list[str] | None = None,
    ) -> Sequence[LaptopConfiguration]:
        """Fetch active in-stock laptops with loaded offers and metrics for TOPSIS ranking."""
        stmt = (
            select(LaptopConfiguration)
            .options(
                selectinload(LaptopConfiguration.offers),
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.community_pros_cons),
            )
            .where(LaptopConfiguration.in_stock.is_(True))
            .where(LaptopConfiguration.min_price_egp >= PricingDomainService.MIN_REALISTIC_LAPTOP_PRICE)
        )
        if max_budget_egp is not None:
            stmt = stmt.where(LaptopConfiguration.min_price_egp <= max_budget_egp)
        if brand_filter:
            lower_brands = [b.lower().strip() for b in brand_filter]
            stmt = stmt.where(func.lower(LaptopConfiguration.brand).in_(lower_brands))

        stmt = stmt.order_by(LaptopConfiguration.min_price_egp.asc())
        result = await self.session.execute(stmt)
        return result.scalars().unique().all()

    async def get_unreviewed_laptops(self, *, retry_cooldown_days: int = 7) -> Sequence[LaptopConfiguration]:
        """Fetch unreviewed laptops eligible for scraping (respecting recent 0-evidence cooldown).

        Offers, metrics, and review sources are eagerly loaded so callers can
        resolve chassis keys, aggregate store URLs, or clone siblings cleanly.
        """
        stmt = (
            select(LaptopConfiguration)
            .options(
                selectinload(LaptopConfiguration.offers),
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.review_sources),
                selectinload(LaptopConfiguration.community_pros_cons),
            )
            .where(LaptopConfiguration.has_reviews.is_(False))
        )
        if retry_cooldown_days > 0:
            cutoff = utcnow() - timedelta(days=retry_cooldown_days)
            stmt = stmt.where(
                or_(
                    LaptopConfiguration.reviews_checked_at.is_(None),
                    LaptopConfiguration.reviews_checked_at <= cutoff,
                )
            )
        stmt = stmt.order_by(LaptopConfiguration.laptop_added_at.asc())
        result = await self.session.execute(stmt)
        return result.scalars().unique().all()

    async def mark_laptops_as_reviewed(
        self,
        laptop_ids: Sequence[uuid.UUID],
        timestamp: datetime | None = None,
    ) -> int:
        """Flag the given laptops as reviewed and stamp their review check time.

        Returns the number of rows matched by the bulk update.
        """
        ids = list(laptop_ids)
        if not ids:
            return 0

        stmt = (
            update(LaptopConfiguration)
            .where(LaptopConfiguration.id.in_(ids))
            .values(
                has_reviews=True,
                reviews_checked_at=timestamp or utcnow(),
            )
        )
        result = await self.session.execute(stmt)
        await self.session.flush()
        return result.rowcount or 0

    async def get_reviewed_donors_by_chassis_keys(
        self,
        chassis_keys: Sequence[str],
    ) -> dict[str, LaptopConfiguration]:
        """Return the richest already-reviewed sibling configuration per ``chassis_key``."""
        unique_keys = list(dict.fromkeys(str(k) for k in chassis_keys if k))
        if not unique_keys:
            return {}

        stmt = (
            select(LaptopConfiguration)
            .options(
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.review_sources),
            )
            .where(LaptopConfiguration.has_reviews.is_(True))
            .where(LaptopConfiguration.chassis_key.in_(unique_keys))
            .order_by(
                LaptopConfiguration.reviews_evidence_count.desc(),
                LaptopConfiguration.reviews_checked_at.desc(),
            )
        )
        rows = (await self.session.execute(stmt)).scalars().unique().all()

        donors: dict[str, LaptopConfiguration] = {}
        for row in rows:
            key = row.chassis_key
            if not key:
                continue
            existing = donors.get(key)
            if existing is None or (not existing.review_sources and row.review_sources):
                donors[key] = row
        return donors

    async def _apply_review_profile(
        self,
        laptop: LaptopConfiguration,
        *,
        pros_en: Any,
        pros_ar: Any,
        cons_en: Any,
        cons_ar: Any,
        evidence_count: int,
        community_nlp_score: float | None,
        aspect_scores: Mapping[str, Any],
        reviewed_at: datetime,
        has_sources: bool,
        raw_sources: Any,
        has_real_evidence: bool = True,
    ) -> None:
        """Apply bilingual pros/cons, NLP aspect scores, and review sources onto one laptop row."""
        clean_pros_en, clean_pros_ar = align_bilingual_lists(pros_en, pros_ar)
        clean_cons_en, clean_cons_ar = align_bilingual_lists(cons_en, cons_ar)
        is_unreviewed = (not has_real_evidence) or (
            evidence_count <= 0 and not clean_pros_en and not clean_cons_en and not raw_sources
        )

        if is_unreviewed:
            laptop.pros_en, laptop.pros_ar = [], []
            laptop.cons_en, laptop.cons_ar = [], []
            laptop.reviews_evidence_count = 0
            laptop.has_reviews = False
            laptop.reviews_checked_at = reviewed_at
        else:
            laptop.pros_en, laptop.pros_ar = clean_pros_en, clean_pros_ar
            laptop.cons_en, laptop.cons_ar = clean_cons_en, clean_cons_ar
            laptop.reviews_evidence_count = evidence_count
            laptop.has_reviews = True
            laptop.reviews_checked_at = reviewed_at

        metrics = laptop.metrics
        if metrics is None:
            metrics = LaptopMetrics(
                laptop_id=laptop.id,
                cpu_score=0.0,
                gpu_score=0.0,
                silicon_index=0.0,
                power_therm_score=0.0,
                display_score=0.0,
                mobility_score=0.0,
                longevity_score=0.0,
                ergonomics_score=0.0,
                connectivity_score=0.0,
                community_nlp_score=75.0,
                value_score=0.0,
                thermals_score=75.0,
                acoustics_score=75.0,
                build_and_hinges_score=75.0,
                keyboard_and_trackpad_score=75.0,
                real_battery_and_reliability_score=75.0,
                effective_price_egp=0.0,
                is_recommendable_price=True,
                in_stock_active=True,
                delta_p_watts=0.0,
                simultaneous_load_w=0.0,
                electrical_status="UNKNOWN",
                estimated_battery_hours=0.0,
                silicon_tier="STANDARD",
                display_tier="STANDARD",
                portability_tier="BALANCED",
                upgradeability_tier="MODERATE",
                is_copilot_plus_pc=False,
                pricing_status="IN_STOCK_ACTIVE",
                updated_at=reviewed_at,
            )
            laptop.metrics = metrics
            self.session.add(metrics)

        if is_unreviewed:
            metrics.community_nlp_score = 75.0
            for key in _REVIEW_ASPECT_KEYS:
                setattr(metrics, key, 75.0)
        else:
            if community_nlp_score is not None:
                metrics.community_nlp_score = community_nlp_score

            for key in _REVIEW_ASPECT_KEYS:
                score = _coerce_optional_float(aspect_scores.get(key))
                if score is not None:
                    setattr(metrics, key, score)

        metrics.updated_at = reviewed_at

        if is_unreviewed:
            laptop.review_sources.clear()
            await self.session.flush()
        elif has_sources:
            # Replace the collection idempotently: delete existing rows and
            # flush before inserting so the (configuration, url) unique
            # constraint can never observe both generations in one flush.
            laptop.review_sources.clear()
            await self.session.flush()
            laptop.review_sources.extend(build_review_sources(laptop.id, raw_sources))

    async def clone_reviews_from_donors(
        self,
        pairs: Sequence[tuple[LaptopConfiguration, LaptopConfiguration]],
        timestamp: datetime | None = None,
    ) -> int:
        """Clone review intelligence and source links from reviewed chassis siblings."""
        if not pairs:
            return 0

        cloned_count = 0
        fallback_now = timestamp or utcnow()
        for target, donor in pairs:
            donor_aspects = (
                {
                    key: getattr(donor.metrics, key, None)
                    for key in _REVIEW_ASPECT_KEYS
                    if getattr(donor.metrics, key, None) is not None
                }
                if donor.metrics is not None
                else {}
            )
            donor_nlp = _coerce_optional_float(donor.metrics.community_nlp_score) if donor.metrics is not None else None
            if donor.chassis_key and not target.chassis_key:
                target.chassis_key = donor.chassis_key

            await self._apply_review_profile(
                target,
                pros_en=donor.pros_en,
                pros_ar=donor.pros_ar,
                cons_en=donor.cons_en,
                cons_ar=donor.cons_ar,
                evidence_count=donor.reviews_evidence_count or 0,
                community_nlp_score=donor_nlp,
                aspect_scores=donor_aspects,
                reviewed_at=donor.reviews_checked_at or fallback_now,
                has_sources=True,
                raw_sources=donor.review_sources,
            )
            cloned_count += 1

        await self.session.flush()
        return cloned_count

    async def update_review_intelligence_by_canonical_ids(
        self,
        results: Mapping[str, Any],
        timestamp: datetime | None = None,
    ) -> int:
        """Persist community review intelligence keyed by ``canonical_id``.

        Each value may be a mapping/DTO containing ``pros_en``, ``pros_ar``,
        ``cons_en``, ``cons_ar``, ``evidence_count``, ``community_nlp_score``
        and an ``aspect_scores`` mapping. The bilingual lists and evidence count
        live on ``LaptopConfiguration``; the NLP and aspect scores live on the
        associated ``LaptopMetrics`` row.

        Returns the number of catalog rows matched and updated.
        """
        if not results:
            return 0

        stmt = (
            select(LaptopConfiguration)
            .where(LaptopConfiguration.canonical_id.in_(list(results.keys())))
            .options(
                selectinload(LaptopConfiguration.metrics),
                selectinload(LaptopConfiguration.review_sources),
            )
        )
        laptops = (await self.session.execute(stmt)).scalars().unique().all()

        reviewed_at = timestamp or utcnow()
        updated_count = 0

        for laptop in laptops:
            payload = _normalize_review_payload(results.get(laptop.canonical_id))
            if not payload:
                continue

            aspects = payload.get("aspect_scores")
            aspect_map: dict[str, Any] = dict(aspects) if isinstance(aspects, Mapping) else {}
            for key in _REVIEW_ASPECT_KEYS:
                if key not in aspect_map and key in payload:
                    aspect_map[key] = payload[key]

            await self._apply_review_profile(
                laptop,
                pros_en=payload.get("pros_en"),
                pros_ar=payload.get("pros_ar"),
                cons_en=payload.get("cons_en"),
                cons_ar=payload.get("cons_ar"),
                evidence_count=_coerce_optional_int(payload.get("evidence_count")) or 0,
                community_nlp_score=_coerce_optional_float(payload.get("community_nlp_score")),
                aspect_scores=aspect_map,
                reviewed_at=reviewed_at,
                has_sources="review_sources" in payload,
                raw_sources=payload.get("review_sources"),
                has_real_evidence=payload.get("has_real_evidence") is not False,
            )
            updated_count += 1

        await self.session.flush()
        return updated_count
