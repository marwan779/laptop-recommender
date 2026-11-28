"""Pure physical-aspect recalibration rules (no I/O, no model or DB access)."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Sequence

_BASELINE_ASPECT_RE = re.compile(
    r"Thermals:\s*([\d.]+)/100,\s*Fan Noise/Acoustics:\s*([\d.]+)/100,\s*"
    r"Chassis Build & Hinges:\s*([\d.]+)/100,\s*Keyboard & Trackpad:\s*([\d.]+)/100,\s*"
    r"Real Battery & Reliability:\s*([\d.]+)/100"
)
_NEGATED_METAL_RE = re.compile(
    r"(?i)\b(?:not|no|non[-\s]?|rather\s+than|instead\s+of|unlike|without|than)\s+"
    r"(?:an?\s+|all[-\s]?)?(?:metal|alumin(?:um|ium)|magnesium|alloy)\b"
)
_POSITIVE_METAL_RE = re.compile(r"(?i)\b(?:metal|alumin(?:um|ium)|magnesium|alloy)\b")
_PLASTIC_CHASSIS_RE = re.compile(
    r"(?i)\b(?:all[-\s]?plastic|fully\s+plastic|entirely\s+plastic|mostly\s+plastic|"
    r"plastic\s+(?:chassis|build|body|frame|lid|deck|shell|construction)|polycarbonate)\b|بلاستيك"
)
_FLEX_WOBBLE_RE = re.compile(
    r"(?i)\b(?:flex|flexing|wobble|wobbly|creak|creaking|flimsy|weak\s+hinges?)\b|مرونة|اهتزاز|مفصلات\s+ضعيفة"
)
_MIL_STD_RE = re.compile(r"(?i)\bmil[-\s]?std(?:[-\s]?810[gh])?\b")


def has_positive_metal_mention(text: str) -> bool:
    """Return True when `text` mentions metal/aluminum/alloy outside negation or comparison."""
    cleaned = _NEGATED_METAL_RE.sub(" ", str(text or ""))
    return bool(_POSITIVE_METAL_RE.search(cleaned))


def has_plastic_build_complaint(cons: Optional[Sequence[str]]) -> bool:
    """Return True when cons complain of a plastic build with flex/wobble or negated metal."""
    if not cons:
        return False
    joined = " ".join(str(c) for c in cons if c).strip()
    if not joined or not _PLASTIC_CHASSIS_RE.search(joined):
        return False
    low = joined.lower()
    return bool(
        _FLEX_WOBBLE_RE.search(joined)
        or _NEGATED_METAL_RE.search(joined)
        or "all-plastic" in low
        or "fully plastic" in low
    )


def _extract_baseline_aspects(prof: Dict[str, Any], fallback_aspects: Dict[str, Any]) -> Dict[str, float]:
    synth_en = str(prof.get("synthesized_review_en") or "")
    m = _BASELINE_ASPECT_RE.search(synth_en)
    if m:
        return {
            "thermals_score": float(m.group(1)),
            "acoustics_score": float(m.group(2)),
            "build_and_hinges_score": float(m.group(3)),
            "keyboard_and_trackpad_score": float(m.group(4)),
            "real_battery_and_reliability_score": float(m.group(5)),
        }
    return {
        "thermals_score": float(fallback_aspects.get("thermals_score", 78.0)),
        "acoustics_score": float(fallback_aspects.get("acoustics_score", 78.0)),
        "build_and_hinges_score": float(fallback_aspects.get("build_and_hinges_score", 78.0)),
        "keyboard_and_trackpad_score": float(fallback_aspects.get("keyboard_and_trackpad_score", 78.0)),
        "real_battery_and_reliability_score": float(fallback_aspects.get("real_battery_and_reliability_score", 78.0)),
    }


def _recalibrate_item(
    ident: Dict[str, Any],
    cids: List[str],
    primary_cid: Optional[str],
    base_aspects: Dict[str, float],
    cat_map: Dict[str, Any],
    item_specs: Optional[Dict[str, Any]] = None,
    *,
    pros_en: Optional[Sequence[str]] = None,
    cons_en: Optional[Sequence[str]] = None,
    cons_ar: Optional[Sequence[str]] = None,
) -> Dict[str, Any]:
    primary_lap = cat_map.get(primary_cid) if primary_cid else None
    if not primary_lap:
        for mcid in cids:
            if mcid in cat_map:
                primary_lap = cat_map[mcid]
                break

    fam_low = (
        str(ident.get("brand", "")) + " " +
        str(ident.get("laptop_family", "")) + " " +
        str(ident.get("laptop_model", ""))
    ).lower()

    if isinstance(item_specs, dict) and item_specs:
        s = item_specs
        dm = item_specs.get("derived_metrics") or (primary_lap or {}).get("derived_metrics") or {}
    elif primary_lap:
        s = primary_lap.get("specs") or {}
        dm = primary_lap.get("derived_metrics") or {}
    else:
        s = None
        dm = None

    if s is not None:
        gpu = s.get("gpu") or {}
        cpu = s.get("cpu") or {}
        silicon = (dm or {}).get("silicon") or {}
        mobility = (dm or {}).get("mobility") or {}
        longevity = (dm or {}).get("longevity") or {}
        raw_integrated = gpu.get("integrated")
        is_igpu = True if raw_integrated is None else bool(raw_integrated)
        tgp_w = float(silicon.get("inferred_tgp_w") or gpu.get("tgp_watts") or 0.0)
        cpu_w = float(cpu.get("base_power_w") or 28.0)
        batt_hrs = float(mobility.get("battery_hours_estimate") or 5.0)
        chassis_tier = str(longevity.get("chassis_tier") or "")
    else:
        is_igpu = True
        tgp_w = 0.0
        cpu_w = 28.0
        batt_hrs = 5.5
        chassis_tier = ""

    # 1. Stretch baseline scores away from the 75.0 Bayesian center (1.25x avoids 96/42 saturation)
    def stretch(val: float, lo: float = 42.0, hi: float = 96.0) -> float:
        stretched = 75.0 + (float(val) - 75.0) * 1.25
        return round(max(lo, min(hi, stretched)), 1)

    therm = stretch(base_aspects.get("thermals_score", 78.0))
    acoust = stretch(base_aspects.get("acoustics_score", 78.0))
    build = stretch(base_aspects.get("build_and_hinges_score", 78.0))
    kb = stretch(base_aspects.get("keyboard_and_trackpad_score", 78.0))

    # 2. Differentiate Build & Hinges by actual chassis material & review evidence
    cons_texts = [str(c) for c in (*(cons_en or ()), *(cons_ar or ())) if c]
    pros_texts = [str(p) for p in (pros_en or ()) if p]
    plastic_complaint = has_plastic_build_complaint(cons_texts)
    chassis_is_metal = has_positive_metal_mention(chassis_tier)
    has_positive_metal_in_pros = any(has_positive_metal_mention(p) for p in pros_texts)
    has_mil_std_in_pros = any(_MIL_STD_RE.search(p) for p in pros_texts)

    if plastic_complaint:
        # Explicit plastic + flex/wobble or negated-metal cons forbid jumping to metal-tier 89.0
        build = min(build, 71.5)
    elif chassis_is_metal or any(
        k in fam_low
        for k in ["prestige", "zenbook", "proart", "zephyrus", "legion pro", "strix scar", "omnibook", "yoga", "thinkpad", "latitude"]
    ):
        build = max(build, 84.5 if "omnibook" in fam_low or "latitude" in fam_low else 89.0)
    elif any(k in fam_low for k in ["flex", "victus", "15-fd", "15-fc", "255 g", "250 g", "aspire", "modern", "ideapad 1", "ideapad 3"]):
        build = min(build, 71.5)
    elif has_positive_metal_in_pros and has_mil_std_in_pros:
        # Hybrid metal-lid + MIL-STD-810H (e.g., ASUS TUF) without plastic-flex cons
        build = max(build, 78.0)

    # 3. Anchor Real Battery Run-Time to actual estimated battery endurance & HX/dGPU power draw
    raw_batt_score = 38.0 + (batt_hrs - 2.5) * 7.2
    if not is_igpu and (cpu_w >= 55.0 or tgp_w >= 115.0):
        raw_batt_score = min(raw_batt_score, 61.5)
        acoust = min(acoust, 72.5)
    elif is_igpu and batt_hrs >= 7.0:
        raw_batt_score = max(raw_batt_score, 86.5)

    batt = round(max(45.0, min(95.0, raw_batt_score)), 1)
    updated_aspects = {
        "thermals_score": therm,
        "acoustics_score": acoust,
        "build_and_hinges_score": build,
        "keyboard_and_trackpad_score": kb,
        "real_battery_and_reliability_score": batt,
    }
    comm_score = round(0.30 * therm + 0.15 * acoust + 0.25 * build + 0.15 * kb + 0.15 * batt, 2)
    return {"community_nlp_score": comm_score, "aspect_scores": updated_aspects}
