"""Pure helpers for normalizing bilingual community review text."""

from __future__ import annotations

from collections.abc import Iterable


def _clean_list(values: Iterable[object] | None) -> list[str]:
    if not values:
        return []
    return [str(value).strip() for value in values if value is not None and str(value).strip()]


def align_bilingual_lists(
    en_list: Iterable[object] | None,
    ar_list: Iterable[object] | None,
) -> tuple[list[str], list[str]]:
    """Keep English review lists 1:1 with their verified Arabic counterparts.

    The first ``len(ar_list)`` English items are the hardware-verified
    translations of the Arabic list. Any trailing English items are
    family-level editorial tags that may describe a different SKU, so they are
    dropped whenever both lists are non-empty and English is longer.
    """
    english = _clean_list(en_list)
    arabic = _clean_list(ar_list)

    if english and arabic and len(english) > len(arabic):
        english = english[: len(arabic)]

    return english, arabic


COMMUNITY_POSTFIX = " [Community]"


def format_community_point(text: str) -> str:
    """Ensure a community-contributed point carries the `` [Community]`` postfix."""
    cleaned = text.strip()
    if not cleaned:
        return ""
    if cleaned.endswith(COMMUNITY_POSTFIX.strip()):
        return cleaned
    return f"{cleaned}{COMMUNITY_POSTFIX}"


def merge_community_pros_cons(
    pros_en: list[str],
    pros_ar: list[str],
    cons_en: list[str],
    cons_ar: list[str],
    community_items: Iterable[object] | None,
) -> tuple[list[str], list[str], list[str], list[str]]:
    """Append approved community pros/cons with `` [Community]`` postfix."""
    merged_pros_en = list(pros_en)
    merged_pros_ar = list(pros_ar)
    merged_cons_en = list(cons_en)
    merged_cons_ar = list(cons_ar)
    if not community_items:
        return merged_pros_en, merged_pros_ar, merged_cons_en, merged_cons_ar

    for item in community_items:
        point_type = str(getattr(item, "point_type", "")).strip().upper()
        en = format_community_point(str(getattr(item, "text_en", "") or ""))
        ar = format_community_point(str(getattr(item, "text_ar", "") or ""))
        if not en and not ar:
            continue
        if point_type == "PRO":
            if en:
                merged_pros_en.append(en)
            if ar:
                merged_pros_ar.append(ar)
        elif point_type == "CON":
            if en:
                merged_cons_en.append(en)
            if ar:
                merged_cons_ar.append(ar)

    return merged_pros_en, merged_pros_ar, merged_cons_en, merged_cons_ar


__all__ = [
    "COMMUNITY_POSTFIX",
    "align_bilingual_lists",
    "format_community_point",
    "merge_community_pros_cons",
]
