"""Pure Hardware Metrics Engine (derives 8 hardware indices + flat TOPSIS input vector).

Zero file, database, network, or web framework dependencies.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any, Dict, Optional

from app.domain.gpu_power_policy import evaluate_gpu_tgp
from app.domain.pricing import DEFAULT_COMMUNITY_NLP_SCORE, calculate_calibrated_value_score
from app.domain.reviews.chassis_material import has_positive_metal_mention

# Reference Benchmark Scores (Normalized 0-100 scale across mobile silicon)
CPU_BENCHMARK_MAP: Dict[str, float] = {
    "Core Ultra 9 285HX": 99.0,
    "Ryzen 9 9955HX": 98.5,
    "Core Ultra 9 275HX": 97.0,
    "Ryzen AI Max+ 395": 96.5,
    "Core i9-14900HX": 94.0,
    "Ryzen 9 8940HX": 92.5,
    "Core Ultra 7 255HX": 91.0,
    "Core i7-14700HX": 90.0,
    "Ryzen AI 9 HX 370": 88.5,
    "Core i7-14650HX": 86.5,
    "Core i7-13700HX": 85.0,
    "Core i7-13650HX": 84.0,
    "Ryzen 7 8745HX": 83.5,
    "Core i9-13900H": 83.0,
    "Core Ultra 9 285H": 84.5,
    "Core Ultra X9 378H": 85.0,
    "Core Ultra 9 386H": 84.0,
    "Core i7-13645HX": 82.0,
    "Core Ultra 9 185H": 81.0,
    "Core Ultra 7 255H": 80.5,
    "Core Ultra 7 356H": 81.0,
    "Core 9 270H": 79.5,
    "Ryzen AI 7 350": 79.0,
    "Ryzen 7 8845HS": 78.5,
    "Ryzen 7 260": 78.0,
    "Core i7-13700H": 77.5,
    "Core i5-14450HX": 76.5,
    "Core i5-13450HX": 75.5,
    "Core Ultra 7 155H": 76.0,
    "Core 7 240H": 75.0,
    "Core i7-13620H": 74.5,
    "Ryzen 7 250": 74.0,
    "Core Ultra 5 225H": 74.0,
    "Core i7-12700H": 73.0,
    "Core i5-13500H": 72.0,
    "Ryzen 7 170": 71.0,
    "CoreUltra 7 258V": 72.5,
    "Core Ultra 7 258V": 72.5,
    "Core Ultra 7 256V": 72.0,
    "Core Ultra 7 355": 71.5,
    "Core 7 350": 71.0,
    "Core 5 210H": 69.5,
    "Core i5-13420H": 68.5,
    "Core 5 205H": 67.5,
    "Core i5-12450HX": 67.0,
    "Core i7-11800H": 66.5,
    "Ryzen 7 7445HS": 66.0,
    "Ryzen 7 5800H": 65.0,
    "Core Ultra 5 125H": 68.0,
    "Snapdragon X X1-26-100": 67.0,
    "Core Ultra 5 226V": 66.5,
    "Ryzen AI 5 330": 65.5,
    "Core Ultra 7 255U": 65.0,
    "Core Ultra 5 325": 64.5,
    "Core Ultra 5 322": 63.5,
    "Core Ultra 7 155U": 63.0,
    "Core 7 150U": 62.5,
    "Core Ultra 5 235U": 62.0,
    "Core Ultra 5 225U": 61.5,
    "Core i7-1355U": 61.0,
    "Core Ultra 5 125U": 60.5,
    "Ryzen 5 7535U": 60.0,
    "Ryzen 5 7235HS": 59.0,
    "Core 5 120U": 59.0,
    "Ryzen 5 150": 58.0,
    "Core i5-1335U": 57.5,
    "Core i5-1334U": 57.0,
    "Ryzen 5 40": 54.0,
    "Core i7-1165G7": 52.0,
    "Core i5-1135G7": 49.0,
    "Core i3-1315U": 48.0,
    "Core i3-1305U": 45.0,
    "Core i3-1215U": 46.0,
    "Core i3-1005G1": 35.0,
    "Ryzen 3 3250U": 32.0,
    "Athlon Silver 3050U": 25.0,
    "Celeron N3350": 15.0,
}

# GPU Reference: (base_score_at_full_tgp, reference_full_tgp_w)
GPU_BENCHMARK_MAP: Dict[str, tuple] = {
    "GeForce RTX 5090": (100.0, 175.0),
    "GeForce RTX 4090": (93.0, 175.0),
    "GeForce RTX 5080": (89.0, 175.0),
    "GeForce RTX 4080": (83.0, 175.0),
    "GeForce RTX 5070 Ti": (79.0, 140.0),
    "GeForce RTX 5070": (71.0, 115.0),
    "GeForce RTX 4070": (66.0, 115.0),
    "GeForce RTX 5060": (63.0, 115.0),
    "AMD Radeon 8060S": (61.0, 0.0),  # Strix Halo 40-CU integrated beast
    "GeForce RTX 4060": (57.0, 115.0),
    "GeForce RTX 5050": (54.0, 100.0),
    "GeForce RTX 4050": (48.0, 105.0),
    "GeForce RTX 3060": (45.0, 115.0),
    "GeForce RTX 3050": (37.0, 80.0),
    "GeForce RTX 2050": (30.0, 65.0),
    "Intel Arc B390 GPU": (33.0, 0.0),
    "Intel Arc 140V": (29.0, 0.0),
    "Intel Arc 140T": (28.5, 0.0),
    "AMD Radeon 780M": (27.5, 0.0),
    "Intel Arc 130V": (26.0, 0.0),
    "Intel Arc 130T": (25.5, 0.0),
    "Intel Arc Graphics (8 Xe-cores)": (25.0, 0.0),
    "Intel Arc graphics (7 Xe-cores)": (23.5, 0.0),
    "Intel Arc Graphics": (24.0, 0.0),
    "Qualcomm Adreno X1-45": (22.0, 0.0),
    "AMD Radeon 660M": (20.5, 0.0),
    "GeForce MX350": (19.5, 25.0),
    "GeForce MX330": (17.5, 25.0),
    "AMD Radeon 820M (2 graphics cores)": (17.0, 0.0),
    "Intel Graphics (96 execution units)": (18.5, 0.0),
    "Intel Graphics (96 EUs, up to 1.55 GHz)": (18.5, 0.0),
    "Intel Iris Xe Graphics": (18.0, 0.0),
    "Intel Graphics (80 EUs; maximum dynamic frequency 1.3 GHz)": (16.5, 0.0),
    "Intel Graphics (4 Xe-cores; max dynamic frequency 1.95 GHz)": (16.5, 0.0),
    "Intel Graphics (4 Xe-cores)": (16.0, 0.0),
    "Intel UHD Graphics": (13.5, 0.0),
    "AMD Radeon 610M": (12.5, 0.0),
    "AMD Radeon Graphics (3 graphics cores; 1200 MHz)": (12.0, 0.0),
    "AMD Radeon Vega 3 Graphics": (10.5, 0.0),
    "Intel HD Graphics": (7.0, 0.0),
}

LEGACY_ARCHIVED_IDS = {
    "laptop_hp_255_255g8",
    "laptop_hp_2e9j0ea_2e9j0ea",
    "laptop_dell_3510_dell_base_i5_1135g7_mx350_2gb_4gb_1024gb",
    "laptop_lenovo_ideapad_gaming_3_ideapadgaming3",
    "laptop_dell_g15_g155511",
    "laptop_gigabyte_gaming_a16_a16ga6h",
}

_DGPU_TITLE_RE = re.compile(
    r"\b(RTX\s*\d{4}(?:\s*Ti)?|GTX\s*\d{4}(?:\s*Ti)?|RX\s*[67]\d{3}\w*|ARC\s*A\d{3}\w*)\b",
    re.I,
)


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return round(max(lo, min(hi, float(val))), 2)


def _normalize_extracted_dgpu(token: str) -> str:
    """Normalize a discrete GPU pattern extracted from a laptop title."""
    cleaned = " ".join(str(token).split()).upper()
    cleaned = re.sub(r"\b(RTX|GTX|RX|ARC)\s*(\d)", r"\1 \2", cleaned)
    if cleaned.startswith(("RTX", "GTX")):
        cleaned = cleaned.replace(" TI", " Ti")
        return f"GeForce {cleaned}"
    if cleaned.startswith("RX"):
        return f"AMD Radeon {cleaned}"
    if cleaned.startswith("ARC"):
        return f"Intel Arc {cleaned[3:].strip()}"
    return cleaned


def _lookup_gpu_benchmark(gpu_model: str, is_igpu: bool) -> tuple:
    """Exact then case-insensitive longest-key lookup in GPU_BENCHMARK_MAP."""
    if gpu_model in GPU_BENCHMARK_MAP:
        return GPU_BENCHMARK_MAP[gpu_model]
    model_low = str(gpu_model or "").lower()
    for k in sorted(GPU_BENCHMARK_MAP.keys(), key=len, reverse=True):
        if k.lower() in model_low:
            return GPU_BENCHMARK_MAP[k]
    return (18.0 if is_igpu else 45.0, 0.0 if is_igpu else 95.0)


def compute_laptop_metrics(
    laptop: Dict[str, Any],
    community_reviews: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute all 8 hardware/ergonomics indices (including split criteria) and TOPSIS inputs."""
    if community_reviews is None:
        community_reviews = laptop.get("derived_metrics", {}).get("community_reviews")
    specs = laptop["specs"]
    cpu = specs.get("cpu", {})
    gpu = specs.get("gpu", {})
    mem = specs.get("memory", {})
    sto = specs.get("storage", {})
    disp = specs.get("display", {})
    pwr = specs.get("power_battery", {})
    phys = specs.get("physical", {})
    sec = specs.get("build_security", {})
    aud = specs.get("audio_webcam", {})
    conn = specs.get("connectivity", {})
    ident = specs.get("identity", {})
    source_table = laptop.get("raw_store_context", {}).get("source_table", {})
    raw_all_text = (
        str(disp.get("raw_spec") or "")
        + " "
        + str(gpu.get("raw_spec") or "")
        + " "
        + str(conn.get("raw_spec") or "")
        + " "
        + json.dumps(source_table, ensure_ascii=False)
    ).lower()

    # =========================================================================
    # METRIC 1: SILICON PERFORMANCE (CPU & GPU + RAM Bandwidth + AI Readiness)
    # =========================================================================
    cpu_model = cpu.get("model") or ""
    base_cpu_score = CPU_BENCHMARK_MAP.get(cpu_model)
    if base_cpu_score is None:
        cores = float(cpu.get("cores") or 8)
        threads = float(cpu.get("threads") or 12)
        boost = float(cpu.get("clock_boost_ghz") or 4.5)
        cache = float(cpu.get("cache_mb") or 16)
        base_cpu_score = _clamp(
            cores * 2.5 + threads * 0.8 + (boost - 3.0) * 8.0 + cache * 0.35,
            15.0,
            98.0,
        )

    mem_type = str(mem.get("memory_type") or "DDR5").upper()
    mem_layout = str(mem.get("layout") or "").lower()
    mem_channels = str(mem.get("channels") or "").lower()
    m_spd = re.search(r"(\d{4})", str(mem.get("speed") or ""))
    mem_speed_mhz = (
        int(m_spd.group(1))
        if m_spd
        else (6400 if "LPDDR5" in mem_type else (5200 if "DDR5" in mem_type else 3200))
    )

    is_dual_channel = (
        "dual" in mem_channels
        or mem_layout.startswith("2 x")
        or "LPDDR5" in mem_type
        or "dual-channel" in str(mem.get("raw_spec") or "").lower()
        or (int(mem.get("capacity_gb") or 16) >= 32)
    )
    ram_bw_mult = (
        1.05
        if (is_dual_channel and mem_speed_mhz >= 5200)
        else (1.02 if is_dual_channel else 1.0)
    )
    effective_cpu_score = _clamp(base_cpu_score * ram_bw_mult, 10.0, 100.0)

    # GPU Scoring (with defensive iGPU vs dGPU guard + fallback extraction from title)
    gpu_model = gpu.get("model") or "Intel UHD Graphics"
    is_igpu = bool(gpu.get("integrated", True))
    vram_gb = float(gpu.get("vram_gb") or 0.0)
    actual_tgp = float(gpu.get("tdp_w") or 0.0)

    if is_igpu:
        m_title = _DGPU_TITLE_RE.search(str(laptop.get("title") or ""))
        if vram_gb >= 4.0 or actual_tgp >= 35.0 or m_title is not None:
            is_igpu = False
            if m_title is not None:
                gpu_model = _normalize_extracted_dgpu(m_title.group(1))

    gpu_ref_score, gpu_ref_tgp = _lookup_gpu_benchmark(gpu_model, is_igpu)
    gpu_eval = evaluate_gpu_tgp(gpu_model, is_igpu, actual_tgp)

    if is_igpu or gpu_ref_tgp <= 0:
        scale_factor_gpu = round(ram_bw_mult, 3)
        effective_gpu_score = _clamp(gpu_ref_score * scale_factor_gpu, 5.0, 100.0)
        tgp_source = gpu_eval.tier
    else:
        actual_tgp_eff = actual_tgp if actual_tgp > 0 else gpu_ref_tgp * 0.85
        ratio = max(0.4, min(1.35, actual_tgp_eff / gpu_ref_tgp))
        scale_factor_gpu = round(max(0.72, min(1.10, ratio**0.32)), 3)
        vram_bonus = 2.5 if str(gpu.get("vram_type") or "").upper() == "GDDR7" else 0.0
        effective_gpu_score = _clamp(gpu_ref_score * scale_factor_gpu + vram_bonus, 15.0, 100.0)
        tgp_source = gpu_eval.tier

    gpu_compute_score = effective_gpu_score
    if is_igpu or vram_gb < 4.0:
        vram_score = 15.0
    elif vram_gb >= 16.0:
        vram_score = 100.0
    elif vram_gb >= 12.0:
        vram_score = 88.0
    elif vram_gb >= 8.0:
        vram_score = 74.0
    elif vram_gb >= 6.0:
        vram_score = 58.0
    else:
        vram_score = 40.0

    npu_tops = float(cpu.get("npu_tops") or 0.0)
    gpu_ai_tops = float(gpu.get("ai_tops") or 0.0)
    total_ai_tops = round(npu_tops + gpu_ai_tops, 1)
    is_copilot_plus_pc = bool(npu_tops >= 40.0)
    silicon_index = _clamp(0.45 * effective_cpu_score + 0.55 * effective_gpu_score)

    # =========================================================================
    # METRIC 2: ELECTRICAL POWER SUFFICIENCY MARGIN (Dynamic-Boost Aware)
    # =========================================================================
    adapter_w = float(pwr.get("power_adapter_w") or (65.0 if is_igpu else 170.0))
    cpu_base_w = float(cpu.get("base_power_w") or 28.0)

    if is_igpu:
        board_overhead_w = 15.0
        shared_dynamic_boost_w = 0.0
    else:
        board_overhead_w = 25.0
        if actual_tgp >= 95.0:
            shared_dynamic_boost_w = 20.0 if cpu_base_w >= 55.0 else 15.0
        elif actual_tgp >= 65.0:
            shared_dynamic_boost_w = 15.0 if cpu_base_w >= 55.0 else 10.0
        else:
            shared_dynamic_boost_w = 5.0

    simultaneous_load_w = cpu_base_w + actual_tgp + board_overhead_w - shared_dynamic_boost_w
    delta_p_watts = round(adapter_w - simultaneous_load_w, 1)

    if delta_p_watts >= 15.0:
        electrical_status = "UNCONSTRAINED_HEADROOM"
        power_score = _clamp(88.0 + min(12.0, (delta_p_watts - 15.0) * 0.2))
    elif delta_p_watts >= -5.0:
        electrical_status = "UNCONSTRAINED_HEADROOM"
        power_score = _clamp(80.0 + (delta_p_watts + 5.0) * 0.4)
    else:
        electrical_status = "DEFICIT_THROTTLED"
        power_score = _clamp(65.0 + delta_p_watts * 1.2, 30.0, 75.0)

    # =========================================================================
    # METRIC 3: DISPLAY OPTICS & QUALITY INDEX
    # =========================================================================
    size_in = float(disp.get("size_inches") or 15.6)
    res_w = int(disp.get("resolution_width") or 1920)
    res_h = int(disp.get("resolution_height") or 1080)
    ppi = round(math.hypot(res_w, res_h) / size_in, 1) if size_in > 0 else 141.2

    refresh_hz = int(disp.get("refresh_rate_hz") or (144 if not is_igpu else 60))
    panel_type = str(disp.get("panel_type") or "IPS").upper()
    gamut_str = str(disp.get("color_gamut") or "").lower()
    aspect = str(disp.get("aspect_ratio") or ("16:10" if res_h in [1200, 1600, 1800, 2400] else "16:9"))

    ppi_pts = _clamp((ppi - 110.0) / (280.0 - 110.0) * 25.0, 6.0, 25.0)
    if refresh_hz >= 240:
        hz_pts = 20.0
    elif refresh_hz >= 165:
        hz_pts = 17.5
    elif refresh_hz >= 144:
        hz_pts = 15.0
    elif refresh_hz >= 120:
        hz_pts = 13.0
    elif refresh_hz >= 90:
        hz_pts = 10.0
    else:
        hz_pts = 6.0

    if "dci-p3" in gamut_str or "oled" in panel_type.lower() or "mini-led" in panel_type.lower():
        gamut_pts = 25.0
        gamut_tier = "100% DCI-P3 (Cinema / Pro Creator)"
    elif "100% srgb" in gamut_str or "72% ntsc" in gamut_str or res_w >= 2560:
        gamut_pts = 21.0
        gamut_tier = "100% sRGB (Creator / Gaming Ready)"
    elif "62.5%" in gamut_str:
        gamut_pts = 13.0
        gamut_tier = "62.5% sRGB (Standard)"
    else:
        gamut_pts = 10.0
        gamut_tier = "45% NTSC (Basic)"

    if "OLED" in panel_type or "MINI-LED" in panel_type:
        panel_pts = 15.0
    elif "IPS" in panel_type:
        panel_pts = 11.5
    elif "VA" in panel_type:
        panel_pts = 8.5
    else:
        panel_pts = 5.0

    nits = disp.get("brightness_nits")
    if nits is None:
        if "OLED" in panel_type or "MINI-LED" in panel_type:
            nits_eff = 450
        elif res_w >= 2560 or refresh_hz >= 165:
            nits_eff = 350
        elif not is_igpu or "100% srgb" in gamut_str:
            nits_eff = 300
        else:
            nits_eff = 250
    else:
        nits_eff = int(nits)
    nits_pts = _clamp((nits_eff - 200.0) / (600.0 - 200.0) * 10.0, 2.0, 10.0)
    aspect_pts = 5.0 if aspect in ["16:10", "3:2"] else 3.0

    has_adaptive_sync = bool(
        disp.get("adaptive_sync")
        or "g-sync" in raw_all_text
        or "freesync" in raw_all_text
        or "adaptive-sync" in raw_all_text
    )
    has_hdr = bool(
        disp.get("hdr")
        or "dolby vision" in raw_all_text
        or "displayhdr" in raw_all_text
        or "OLED" in panel_type
    )
    resp_ms = disp.get("response_time_ms")
    bonus_disp = (
        (3.5 if has_adaptive_sync else 0.0)
        + (3.5 if has_hdr else 0.0)
        + (1.5 if (resp_ms is not None and resp_ms <= 3.0) else 0.0)
    )
    display_score = _clamp(
        ppi_pts + hz_pts + gamut_pts + panel_pts + nits_pts + aspect_pts + bonus_disp,
        15.0,
        100.0,
    )

    # Granular Display Split: Gaming (Hz + Response + Sync + Panel) vs Creator (Gamut + Panel + Nits + PPI + Aspect)
    if refresh_hz >= 240:
        g_hz_pts = 55.0
    elif refresh_hz >= 165:
        g_hz_pts = 48.0
    elif refresh_hz >= 144:
        g_hz_pts = 42.0
    elif refresh_hz >= 120:
        g_hz_pts = 34.0
    elif refresh_hz >= 90:
        g_hz_pts = 22.0
    else:
        g_hz_pts = 10.0
    g_resp_pts = 15.0 if (resp_ms is not None and float(resp_ms) <= 3.0) else 5.0
    g_sync_pts = 15.0 if has_adaptive_sync else 0.0
    g_panel_pts = 15.0 if "OLED" in panel_type else (10.0 if "IPS" in panel_type else 5.0)
    display_gaming_score = _clamp(g_hz_pts + g_resp_pts + g_sync_pts + g_panel_pts, 10.0, 100.0)

    if "dci-p3" in gamut_str or "oled" in panel_type.lower() or "mini-led" in panel_type.lower():
        c_gamut_pts = 40.0
    elif "100% srgb" in gamut_str or "72% ntsc" in gamut_str or res_w >= 2560:
        c_gamut_pts = 30.0
    elif "62.5%" in gamut_str:
        c_gamut_pts = 16.0
    else:
        c_gamut_pts = 10.0
    if "OLED" in panel_type or "MINI-LED" in panel_type:
        c_panel_pts = 20.0
    elif "IPS" in panel_type:
        c_panel_pts = 14.0
    elif "VA" in panel_type:
        c_panel_pts = 9.0
    else:
        c_panel_pts = 4.0
    c_nits_pts = _clamp(5.0 + (nits_eff - 200.0) / (600.0 - 200.0) * 15.0, 5.0, 20.0)
    c_ppi_pts = _clamp(5.0 + (ppi - 110.0) / (280.0 - 110.0) * 10.0, 5.0, 15.0)
    c_aspect_pts = 5.0 if aspect in ["16:10", "3:2"] else 0.0
    display_creator_score = _clamp(
        c_gamut_pts + c_panel_pts + c_nits_pts + c_ppi_pts + c_aspect_pts,
        15.0,
        100.0,
    )

    # =========================================================================
    # METRIC 4: ENDURANCE & PORTABILITY INDEX
    # =========================================================================
    batt_wh = float(pwr.get("battery_capacity_wh") or (70.0 if not is_igpu else 50.0))
    weight_kg = float(phys.get("weight_kg") or (2.3 if not is_igpu else 1.65))
    h_front = phys.get("height_front_mm")
    h_rear = phys.get("height_rear_mm")
    if h_front is not None and h_rear is not None:
        eff_thickness_mm = round((float(h_front) + float(h_rear)) / 2.0, 1)
    else:
        eff_thickness_mm = float(phys.get("height_mm") or (23.5 if not is_igpu else 18.5))

    idle_system_w = (
        (6.5 if cpu_base_w <= 28 else (9.5 if cpu_base_w <= 45 else 13.0))
        + (1.5 if not is_igpu else 0.0)
        + (1.0 if res_w >= 2560 else 0.0)
    )
    battery_hours_est = round(batt_wh / idle_system_w, 1)

    batt_pts = _clamp((battery_hours_est - 2.5) / (10.5 - 2.5) * 35.0, 5.0, 35.0)
    weight_pts = _clamp((3.2 - weight_kg) / (3.2 - 1.1) * 35.0, 3.0, 35.0)
    thick_pts = _clamp((30.0 - eff_thickness_mm) / (30.0 - 13.5) * 15.0, 2.0, 15.0)

    has_usb_c_pd = bool(
        pwr.get("usb_c_pd_charging")
        or conn.get("usb_c_power_delivery")
        or "power delivery" in raw_all_text
    )
    has_fast_charge = bool(
        pwr.get("fast_charging") is not False
        and (pwr.get("fast_charging") or pwr.get("fast_charge_50_mins") or batt_wh >= 60.0)
    )
    pd_pts = 10.0 if has_usb_c_pd else 0.0
    fc_pts = 5.0 if has_fast_charge else 0.0

    legacy_mobility_score = _clamp(batt_pts + weight_pts + thick_pts + pd_pts + fc_pts, 15.0, 100.0)
    batt_hrs_pts = _clamp(15.0 + (battery_hours_est - 2.5) / (10.5 - 2.5) * 60.0, 15.0, 75.0)
    battery_score = _clamp(
        batt_hrs_pts + (15.0 if has_usb_c_pd else 0.0) + (10.0 if has_fast_charge else 0.0),
        15.0,
        100.0,
    )
    p_weight_pts = _clamp(10.0 + (3.2 - weight_kg) / (3.2 - 1.1) * 60.0, 10.0, 70.0)
    p_thick_pts = _clamp(5.0 + (30.0 - eff_thickness_mm) / (30.0 - 13.5) * 25.0, 5.0, 30.0)
    pure_portability_score = _clamp(p_weight_pts + p_thick_pts, 15.0, 100.0)

    if weight_kg <= 1.65 and battery_hours_est >= 6.5:
        portability_tier = "ULTRAPORTABLE"
    elif weight_kg <= 2.45:
        portability_tier = "BALANCED"
    else:
        portability_tier = "DESK_BOUND"

    # =========================================================================
    # METRIC 5: UPGRADEABILITY & HARDWARE LONGEVITY
    # =========================================================================
    is_soldered = bool(mem.get("is_soldered", False))
    ram_slots = int(
        mem.get("slot_count") if mem.get("slot_count") is not None else (0 if is_soldered else 2)
    )
    ram_cap = int(mem.get("capacity_gb") or 16)
    max_ram = int(mem.get("max_supported_gb") or max(ram_cap, 32 if ram_slots >= 2 else ram_cap))
    ram_upgradeable = bool(
        ram_slots >= 1 and (not is_soldered or "so-dimm" in str(mem.get("form_factor") or "").lower())
    )

    if ram_slots >= 2 and not is_soldered:
        ram_exp_pts = 30.0
    elif ram_upgradeable:
        ram_exp_pts = 20.0
    else:
        ram_exp_pts = 12.0 if ram_cap >= 32 else (6.0 if ram_cap >= 16 else 0.0)

    max_ram_pts = 10.0 if max_ram >= 64 else (7.0 if max_ram >= 32 else (4.0 if max_ram >= 16 else 1.0))
    ddr_gen_pts = 5.0 if "5" in mem_type else 2.0
    ram_total_pts = min(45.0, ram_exp_pts + max_ram_pts + ddr_gen_pts)

    store_sc = laptop.get("raw_store_context", {}).get("store_slot_count")
    if store_sc == 1 and "one m.2" in (sto.get("raw_spec") or "").lower():
        m2_slots = 1
    else:
        m2_slots = int(sto.get("slot_count") or (2 if not is_igpu else 1))
    m2_slots = min(m2_slots, 3)
    installed_ssds = int(sto.get("installed_ssd_count") or 1)
    free_m2_slots = max(0, m2_slots - installed_ssds)
    sto_iface = str(sto.get("interface") or "PCIe 4.0 NVMe")

    m2_slot_pts = 22.0 if m2_slots >= 2 else 10.0
    free_slot_pts = 10.0 if free_m2_slots >= 1 else 3.0
    pcie_pts = 8.0 if "5.0" in sto_iface else (6.5 if "4.0" in sto_iface else 3.5)
    sto_total_pts = min(40.0, m2_slot_pts + free_slot_pts + pcie_pts)

    chassis_mat = str(sec.get("chassis_material") or "").lower()
    fam_low = str(laptop.get("laptop_family") or "").lower()
    if (has_positive_metal_mention(chassis_mat) or "carbon" in chassis_mat) or any(
        k in fam_low
        for k in [
            "zenbook",
            "proart",
            "zephyrus",
            "aorus",
            "aero",
            "legion",
            "omen",
            "alienware",
            "prestige",
            "thinkpad",
            "envy",
        ]
    ):
        chassis_pts = 14.0
        chassis_tier = "Metal / Reinforced Alloy"
        material_score = 90.0
    elif "abs" in chassis_mat or any(
        k in fam_low
        for k in ["tuf", "loq", "victus", "nitro", "katana", "cyborg", "probook", "expertbook", "latitude"]
    ):
        chassis_pts = 10.5
        chassis_tier = "MIL-STD / High-Grade PC-ABS"
        material_score = 70.0
    else:
        chassis_pts = 7.5
        chassis_tier = "Standard Polycarbonate"
        material_score = 50.0

    legacy_longevity_score = _clamp(ram_total_pts + sto_total_pts + chassis_pts, 15.0, 100.0)
    ram_upg_pts = min(50.0, ram_total_pts * (50.0 / 45.0))
    sto_upg_pts = min(50.0, sto_total_pts * (50.0 / 40.0))
    pure_upgradeability_score = _clamp(ram_upg_pts + sto_upg_pts, 15.0, 100.0)

    rev_build = (community_reviews or {}).get("aspect_scores", {}).get("build_and_hinges_score")
    if rev_build is not None:
        build_quality_score = _clamp(0.5 * material_score + 0.5 * float(rev_build), 15.0, 100.0)
    else:
        build_quality_score = _clamp(material_score, 15.0, 100.0)

    if ram_upgradeable and m2_slots >= 2:
        upgradeability_tier = "MAXIMUM_UPGRADEABLE"
    elif ram_upgradeable or m2_slots >= 2:
        upgradeability_tier = "MODERATE_EXPANSION"
    else:
        upgradeability_tier = "LOCKED_APPLIANCE"

    # =========================================================================
    # METRIC 7: WORK / STUDY / CONFERENCING & ERGONOMICS INDEX
    # =========================================================================
    webcam_res = str(
        aud.get("webcam_resolution")
        or ("1080p" if int(ident.get("release_year") or 2025) >= 2025 else "720p")
    )
    has_ir = bool(
        aud.get("has_ir_camera")
        or "windows hello" in str(sec.get("security_features") or "").lower()
        or "ir camera" in raw_all_text
    )
    has_shutter = bool(aud.get("has_privacy_shutter") or "shutter" in raw_all_text)

    if "5 mp" in webcam_res.lower() or "9 mp" in webcam_res.lower():
        cam_pts = 18.0
    elif "1080" in webcam_res:
        cam_pts = 14.0
    else:
        cam_pts = 8.0
    ir_pts = 9.0 if has_ir else 0.0
    shutter_pts = 8.0 if has_shutter else 0.0
    webcam_total_pts = min(35.0, cam_pts + ir_pts + shutter_pts)

    has_bl = bool(sec.get("has_backlit_keyboard", True))
    bl_type = str(sec.get("keyboard_backlight_type") or ("Backlit" if has_bl else "None"))
    has_numpad = bool(
        sec.get("has_numpad") if sec.get("has_numpad") is not None else (size_in >= 15.6)
    )
    has_copilot = bool(sec.get("has_copilot_key") or "copilot" in raw_all_text)
    pt_dev = str(sec.get("pointing_device") or "Touchpad")

    if not has_bl:
        kb_pts = 6.0
    elif any(k in bl_type.lower() for k in ["per-key", "4-zone", "rgb"]):
        kb_pts = 15.0
    else:
        kb_pts = 12.0
    numpad_pts = 2.0 if has_numpad else 0.0
    copilot_pts = 5.0 if has_copilot else 0.0
    pt_pts = 5.0 if any(k in pt_dev.lower() for k in ["numberpad", "dialpad", "ultranav"]) else 3.0
    kb_total_pts = min(35.0, kb_pts + numpad_pts + copilot_pts + pt_pts)

    has_fp = bool(sec.get("has_fingerprint", False))
    spk_cnt = int(aud.get("speaker_count") or 2)
    aud_sys = str(aud.get("audio_system") or "")
    bio_pts = 12.0 if (has_fp or has_ir) else 4.0
    spk_pts = 10.0 if spk_cnt >= 4 else 7.0
    aud_brand_pts = (
        8.0
        if (
            aud_sys
            or any(k in raw_all_text for k in ["dolby", "dts", "nahimic", "smart amp", "harman", "b&o"])
        )
        else 4.0
    )
    aud_total_pts = min(30.0, bio_pts + spk_pts + aud_brand_pts)
    ergonomics_score = _clamp(webcam_total_pts + kb_total_pts + aud_total_pts, 20.0, 100.0)

    # =========================================================================
    # METRIC 8: CONNECTIVITY & EXTERNAL WORKSTATION INDEX
    # =========================================================================
    wifi_str = str(conn.get("wifi") or "Wi-Fi 6").upper()
    antenna = str(conn.get("wifi_antenna") or "2x2")
    if "WI-FI 7" in wifi_str:
        wifi_pts = 20.0
    elif "6E" in wifi_str:
        wifi_pts = 17.0
    elif "WI-FI 6" in wifi_str:
        wifi_pts = 14.0
    else:
        wifi_pts = 8.0
    ant_pts = 5.0 if "2x2" in antenna else 2.5

    tb_ver = str(conn.get("thunderbolt_version") or "")
    ports_list = conn.get("ports") or []
    ports_joined = " ".join(ports_list).lower()
    has_usb4 = "usb4" in ports_joined or "usb 4" in raw_all_text
    has_dp = bool(conn.get("usb_c_displayport") or tb_ver or has_usb4 or "displayport" in raw_all_text)

    if "5" in tb_ver:
        bus_pts = 30.0
    elif "4" in tb_ver or has_usb4:
        bus_pts = 26.0
    elif has_dp:
        bus_pts = 20.0
    else:
        bus_pts = 10.0

    has_lan = bool(
        conn.get("ethernet")
        if conn.get("ethernet") is not None
        else ("rj-45" in ports_joined or "ethernet" in ports_joined or not is_igpu)
    )
    lan_spd = str(conn.get("ethernet_speed") or ("1 Gbps" if has_lan else "None"))
    lan_pts = 15.0 if "2.5" in lan_spd else (12.0 if has_lan else 3.0)
    pd_conn_pts = 10.0 if has_usb_c_pd else 2.0

    total_port_items = 0
    for p_str in ports_list:
        m_cnt = re.match(r"^\s*(\d+)\s*x ", str(p_str), re.I)
        total_port_items += int(m_cnt.group(1)) if m_cnt else 1
    if total_port_items == 0:
        total_port_items = 5

    port_cnt_pts = min(13.0, total_port_items * 2.0)
    has_cr = bool(conn.get("has_card_reader") or conn.get("card_reader_type"))
    cr_pts = 7.0 if has_cr else 0.0
    connectivity_score = _clamp(
        wifi_pts + ant_pts + bus_pts + lan_pts + pd_conn_pts + port_cnt_pts + cr_pts,
        20.0,
        100.0,
    )

    # =========================================================================
    # METRIC 6: MARKET PRICING & RETAILER ECONOMICS
    # =========================================================================
    cid = laptop["canonical_id"]
    offers = laptop.get("offers", [])
    valid_offers = [o for o in offers if o.get("is_valid_price") and (o.get("price_egp") or 0) >= 5000]
    in_stock_offers = [o for o in valid_offers if o.get("in_stock") is True]

    if cid in LEGACY_ARCHIVED_IDS:
        pricing_status = "LEGACY_ARCHIVED_OUT_OF_STOCK"
        is_recommendable_price = False
        eff_price = laptop.get("min_price_egp")
    elif in_stock_offers:
        pricing_status = "IN_STOCK_ACTIVE"
        is_recommendable_price = True
        eff_price = min(o["price_egp"] for o in in_stock_offers)
    elif valid_offers:
        pricing_status = "OUT_OF_STOCK_RECENT"
        is_recommendable_price = True
        eff_price = min(o["price_egp"] for o in valid_offers)
    else:
        pricing_status = "COMING_SOON_UNPRICED"
        is_recommendable_price = False
        eff_price = None

    ram_norm = (ram_cap / 32.0 * 100.0) if ram_cap <= 32 else 100.0
    if not is_igpu:
        composite_hw = (
            0.28 * effective_cpu_score
            + 0.32 * effective_gpu_score
            + 0.15 * display_score
            + 0.10 * ram_norm
            + 0.15 * legacy_longevity_score
        )
    else:
        composite_hw = (
            0.28 * effective_cpu_score
            + 0.30 * legacy_mobility_score
            + 0.22 * display_score
            + 0.10 * ram_norm
            + 0.10 * build_quality_score
        )
    if eff_price and eff_price >= 10000:
        value_ratio = round(max(0.0, float(composite_hw)) / (float(eff_price) / 1000.0), 3)
        value_score = calculate_calibrated_value_score(composite_hw, eff_price)
    else:
        value_ratio = None
        value_score = 50.0

    # Q1 baseline default (56.0) when community_reviews are not attached yet
    if community_reviews and community_reviews.get("community_nlp_score") is not None:
        community_nlp_score = float(community_reviews["community_nlp_score"])
    else:
        community_nlp_score = DEFAULT_COMMUNITY_NLP_SCORE

    return {
        "topsis_inputs": {
            "cpu_score": effective_cpu_score,
            "gpu_score": effective_gpu_score,
            "gpu_compute_score": gpu_compute_score,
            "vram_score": vram_score,
            "silicon_index": silicon_index,
            "power_therm_score": power_score,
            "display_score": display_score,
            "display_gaming_score": display_gaming_score,
            "display_creator_score": display_creator_score,
            "mobility_score": legacy_mobility_score,
            "battery_score": battery_score,
            "portability_score": pure_portability_score,
            "longevity_score": legacy_longevity_score,
            "upgradeability_score": pure_upgradeability_score,
            "build_quality_score": build_quality_score,
            "ergonomics_score": ergonomics_score,
            "connectivity_score": connectivity_score,
            "community_nlp_score": community_nlp_score,
            "value_score": value_score,
            "effective_price_egp": eff_price,
            "is_recommendable_price": is_recommendable_price,
            "in_stock_active": bool(len(in_stock_offers) > 0 and cid not in LEGACY_ARCHIVED_IDS),
        },
        "silicon": {
            "effective_cpu_score": effective_cpu_score,
            "effective_gpu_score": effective_gpu_score,
            "gpu_compute_score": gpu_compute_score,
            "vram_score": vram_score,
            "silicon_index": silicon_index,
            "inferred_tgp_w": actual_tgp,
            "tgp_source": tgp_source,
            "scale_factor_gpu": scale_factor_gpu,
            "ram_bandwidth_multiplier": ram_bw_mult,
            "is_dual_channel": is_dual_channel,
            "total_ai_tops": total_ai_tops,
            "is_copilot_plus_pc": is_copilot_plus_pc,
            "native_base_max_w": gpu_eval.native_base_max_w,
            "native_max_w": gpu_eval.native_max_w,
            "tgp_utilization_pct": gpu_eval.tgp_utilization_pct,
        },
        "power": {
            "delta_p_watts": delta_p_watts,
            "electrical_status": electrical_status,
            "power_score": power_score,
            "power_adapter_w": adapter_w,
            "simultaneous_load_w": simultaneous_load_w,
        },
        "display": {
            "display_score": display_score,
            "display_gaming_score": display_gaming_score,
            "display_creator_score": display_creator_score,
            "ppi": ppi,
            "refresh_rate_hz": refresh_hz,
            "panel_technology": panel_type,
            "color_gamut_tier": gamut_tier,
            "brightness_nits_effective": nits_eff,
            "aspect_ratio": aspect,
            "has_adaptive_sync": has_adaptive_sync,
            "has_hdr": has_hdr,
        },
        "mobility": {
            "portability_score": pure_portability_score,
            "battery_score": battery_score,
            "mobility_score": legacy_mobility_score,
            "portability_tier": portability_tier,
            "battery_hours_estimate": battery_hours_est,
            "battery_capacity_wh": batt_wh,
            "weight_kg": weight_kg,
            "effective_thickness_mm": eff_thickness_mm,
            "usb_c_pd_charging": has_usb_c_pd,
            "fast_charging": has_fast_charge,
        },
        "longevity": {
            "upgradeability_score": pure_upgradeability_score,
            "build_quality_score": build_quality_score,
            "longevity_score": legacy_longevity_score,
            "upgradeability_tier": upgradeability_tier,
            "ram_upgradeable": ram_upgradeable,
            "ram_slots": ram_slots,
            "max_ram_gb": max_ram,
            "dual_m2_storage": bool(m2_slots >= 2),
            "total_m2_slots": m2_slots,
            "free_m2_slots": free_m2_slots,
            "pcie_gen": sto_iface,
            "chassis_tier": chassis_tier,
        },
        "ergonomics_and_conferencing": {
            "ergonomics_score": ergonomics_score,
            "webcam_resolution": webcam_res,
            "has_ir_camera": has_ir,
            "has_privacy_shutter": has_shutter,
            "has_backlit_keyboard": has_bl,
            "keyboard_backlight_type": bl_type,
            "has_numpad": has_numpad,
            "has_copilot_key": has_copilot,
            "has_fingerprint": has_fp,
            "speaker_count": spk_cnt,
            "audio_system": aud_sys or "Standard Stereo",
        },
        "connectivity_index": {
            "connectivity_score": connectivity_score,
            "wifi": wifi_str,
            "wifi_antenna": antenna,
            "has_ethernet": has_lan,
            "ethernet_speed": lan_spd,
            "thunderbolt_version": tb_ver or ("USB4" if has_usb4 else None),
            "usb_c_displayport": has_dp,
            "usb_c_power_delivery": has_usb_c_pd,
            "has_card_reader": has_cr,
            "total_ports_count": total_port_items,
        },
        "economics": {
            "min_price_egp": eff_price,
            "cheapest_store": laptop.get("cheapest_store"),
            "max_price_egp": laptop.get("max_price_egp"),
            "price_spread_egp": laptop.get("price_spread_egp"),
            "active_offers_count": len(in_stock_offers),
            "pricing_status": pricing_status,
            "value_ratio": value_ratio,
            "value_score": value_score,
        },
    }


def enrich_catalog_with_metrics(input_path: str, output_path: str) -> dict[str, Any]:
    with open(input_path, encoding="utf-8") as f:
        catalog = json.load(f)

    for lap in catalog["laptops"]:
        lap["derived_metrics"] = compute_laptop_metrics(lap)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)

    return catalog


# =========================================================================
# BACKWARDS COMPATIBILITY WRAPPERS FOR CATALOG SERVICE & TESTS
# =========================================================================
clamp = _clamp


def is_laptop_verified_for_metrics(laptop: dict[str, Any]) -> bool:
    specs = laptop.get("specs", {})
    return bool(
        specs.get("cpu", {}).get("model")
        and specs.get("gpu", {}).get("model")
        and specs.get("memory", {}).get("capacity_gb")
        and specs.get("storage", {}).get("capacity_gb")
    )


def calculate_all_hardware_metrics(
    laptop: dict[str, Any],
    cpu_benchmarks: dict[str, Any] | None = None,
    gpu_benchmarks: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return compute_laptop_metrics(laptop)
