"""Unit tests for ReviewsIngestionService and infrastructure repositories/clients."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import httpx

from app.infrastructure.delta_cache_repository import JsonCatalogSpecsProvider, JsonDeltaCacheRepository
from app.infrastructure.fallback_catalog_repository import (
    extract_review_profiles_from_payload,
    load_fallback_catalog,
    load_fallback_reviews_lookup,
)
from app.infrastructure.sovereigneg_client import SovereignEGClient, _call_sovereigneg_model
from app.services.reviews_ingestion_service import ReviewsIngestionService


def test_delta_cache_and_specs_provider(tmp_path: Path) -> None:
    repo = JsonDeltaCacheRepository()
    assert repo.load(None) == {}
    assert repo.load(str(tmp_path / "missing.json")) == {}

    bad_file = tmp_path / "bad.json"
    bad_file.write_text("{not-json", encoding="utf-8")
    assert repo.load(str(bad_file)) == {}

    list_file = tmp_path / "list.json"
    list_file.write_text("[1, 2]", encoding="utf-8")
    assert repo.load(str(list_file)) == {}

    cache_file = tmp_path / "nested" / "cache.json"
    repo.save(str(cache_file), {"k1": {"hash": "abc"}})
    assert repo.load(str(cache_file)) == {"k1": {"hash": "abc"}}

    specs_provider = JsonCatalogSpecsProvider()
    assert specs_provider.load_map(None) == {}
    cat_file = tmp_path / "catalog.json"
    cat_file.write_text(json.dumps({"laptops": [{"canonical_id": "cid-1", "brand": "HP"}]}), encoding="utf-8")
    assert specs_provider.load_map(str(cat_file))["cid-1"]["brand"] == "HP"


def test_fallback_catalog_and_reviews_loaders(tmp_path: Path) -> None:
    assert extract_review_profiles_from_payload([]) == {}  # type: ignore[arg-type]
    assert load_fallback_catalog(str(tmp_path / "missing.json")) == []
    assert load_fallback_reviews_lookup(str(tmp_path / "missing.json")) == {}

    b2_payload = {
        "chassis_reviews": [
            "skip-non-dict",
            {
                "community_nlp_score": 82.0,
                "aspect_scores": {"thermals_score": 80.0},
                "clean_profile_lists": {
                    "pros_en": ["Quiet fans"],
                    "cons_en": ["Dim screen"],
                    "pros_ar": ["مراوح هادئة"],
                    "cons_ar": ["إضاءة متوسطة"],
                },
                "deduplicated_chunks": [
                    {"source_type": "scraped_editorial", "polarity": "pro", "text": "Great keyboard"},
                    {"source_type": "scraped_editorial", "polarity": "con", "text": "Heavy charger"},
                ],
                "matched_canonical_ids": ["cid-1"],
                "primary_canonical_id": "cid-2",
            },
        ]
    }
    b2_file = tmp_path / "b2.json"
    b2_file.write_text(json.dumps(b2_payload), encoding="utf-8")
    lookup_b2 = load_fallback_reviews_lookup(str(b2_file))
    assert "cid-1" in lookup_b2 and "cid-2" in lookup_b2
    assert "Great keyboard" in lookup_b2["cid-1"]["pros_en"]

    b1_payload = {
        "laptops": [
            "skip",
            {"matched_canonical_ids": ["cid-x"]},
            {
                "matched_canonical_ids": ["cid-3"],
                "canonical_id": "cid-4",
                "nlp_review_profile": {
                    "community_nlp_score": 77.0,
                    "pros_en": ["Fast SSD", "Fast SSD"],
                    "cons_en": ["Short battery"],
                },
            },
        ]
    }
    lookup_b1 = extract_review_profiles_from_payload(b1_payload)
    assert len(lookup_b1["cid-3"]["pros_en"]) == 1
    assert "cid-4" in lookup_b1

    cat_file = tmp_path / "cat.json"
    cat_file.write_text(json.dumps({"laptops": [{"canonical_id": "cid-1"}]}), encoding="utf-8")
    assert len(load_fallback_catalog(str(cat_file))) == 1


def test_reviews_ingestion_service_formats_and_recalibrate(tmp_path: Path, monkeypatch) -> None:
    import app.services.reviews_audit_service as audit_mod

    monkeypatch.setattr(
        audit_mod,
        "run_audit_and_dedup",
        lambda reviews_in, catalog_in, dedup_out, tasks_md_out: Path(dedup_out).write_text(
            json.dumps(
                {
                    "chassis_reviews": [
                        {
                            "chassis_key": "lenovo_loq",
                            "matched_canonical_ids": ["lap-1"],
                            "aspect_scores": {"thermals_score": 80.0, "acoustics_score": 75.0},
                            "clean_profile_lists": {"pros_en": ["Cool"], "cons_en": ["Heavy"]},
                            "deduplicated_chunks": [],
                        }
                    ]
                }
            ),
            encoding="utf-8",
        ),
    )

    enrich_calls = []

    def fake_enrich(payload_or_path, catalog_path, mode, force, output_path):
        enrich_calls.append((mode, force))
        Path(output_path).write_text(json.dumps(payload_or_path), encoding="utf-8")
        return payload_or_path, {"enriched_count": 1}

    class _FakeVectorStore:
        def build(self, data, chroma_dir, model_name):
            return {"indexed_documents_count": len(data.get("chassis_reviews", [])), "updated_laptops_count": 1}

    svc = ReviewsIngestionService(enricher=fake_enrich, vector_store=_FakeVectorStore())

    cat_path = tmp_path / "catalog.json"
    cat_path.write_text(
        json.dumps(
            {
                "laptops": [
                    {
                        "canonical_id": "lap-1",
                        "derived_metrics": {"topsis_inputs": {"community_nlp_score": 70.0}},
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    # Format A raw -> enrich + dedup
    raw_a = tmp_path / "raw_a.json"
    raw_a.write_text(json.dumps({"laptops": [{"title": "LOQ", "reviews": ["nice"]}]}), encoding="utf-8")
    b2_out, fmt_a, summary_a = svc.ensure_deduplicated_reviews_file(str(raw_a), catalog_path=str(cat_path))
    assert fmt_a == "format_a_raw"
    assert summary_a == {"enriched_count": 1}
    assert Path(b2_out).exists()
    assert len(enrich_calls) == 1

    from app.domain.enrichment.scoring import validate_enriched_profile
    b1_payload = {
        "laptops": [
            {
                "matched_canonical_ids": ["lap-1"],
                "primary_canonical_id": "lap-1",
                "nlp_review_profile": {
                    "community_nlp_score": 76.0,
                    "aspect_scores": {
                        "thermals_score": 78.0,
                        "acoustics_score": 74.0,
                        "build_and_hinges_score": 76.0,
                        "keyboard_and_trackpad_score": 75.0,
                        "real_battery_and_reliability_score": 77.0,
                    },
                    "pros_en": ["Good screen quality", "Solid chassis build"],
                    "cons_en": ["Average webcam quality", "Heavy power brick"],
                    "pros_ar": ["جودة الشاشة ممتازة وواضحة جدا", "هيكل متين وعالي الجودة للاستخدام"],
                    "cons_ar": ["كاميرا الويب متوسطة في الإضاءة الضعيفة", "الشاحن ثقيل نسبيا أثناء التنقل اليومي"],
                },
            }
        ]
    }
    ok_b1, errs_b1 = validate_enriched_profile(b1_payload["laptops"][0]["nlp_review_profile"])
    assert ok_b1, errs_b1
    b1_path = tmp_path / "b1.json"
    b1_path.write_text(json.dumps(b1_payload, ensure_ascii=False), encoding="utf-8")
    _, fmt_b1, summary_b1 = svc.ensure_deduplicated_reviews_file(str(b1_path), catalog_path=str(cat_path))
    assert fmt_b1 == "format_b1_enriched"
    assert summary_b1["skipped_reason"] == "Already enriched Format B1"

    # Recalibrate B2 + update catalog JSON
    monkeypatch.chdir(tmp_path)
    build_res = svc.build_chroma_reviews_db(
        reviews_json_path=b2_out,
        catalog_json_path=str(cat_path),
        chroma_dir=str(tmp_path / "chroma"),
        recalibrate_first=True,
    )
    assert build_res["indexed_documents_count"] == 1
    updated_cat = json.loads(cat_path.read_text(encoding="utf-8"))
    assert "community_reviews" in updated_cat["laptops"][0]["derived_metrics"]

    # Recalibrate Format B1 directly (auto-converts B1 -> B2 and recalibrates)
    recal_b1 = svc.recalibrate_catalog_and_reviews(
        reviews_path=str(b1_path),
        catalog_path=str(cat_path),
        auto_enrich=False,
    )
    assert "chassis_reviews" in recal_b1


def test_sovereigneg_client_paths(monkeypatch) -> None:
    import app.infrastructure.sovereigneg_client as sov_mod

    monkeypatch.setattr(sov_mod, "load_enricher_env", lambda: None)
    monkeypatch.delenv("ENRICHER_LLM_BASE_URL", raising=False)
    monkeypatch.delenv("ENRICHER_LLM_API_KEY", raising=False)
    parsed, meta = _call_sovereigneg_model("qwen3-32b", [{"role": "user", "content": "hi"}], base_url="", api_key="")
    assert parsed is None
    assert "Missing ENRICHER_LLM_BASE_URL" in meta["error"]

    call_log = []

    class _FakeResp:
        def __init__(self, status_code: int, text: str, json_data=None):
            self.status_code = status_code
            self.text = text
            self._json = json_data or {}

        def raise_for_status(self):
            if self.status_code >= 400:
                req = httpx.Request("POST", "https://llm.test/chat/completions")
                raise httpx.HTTPStatusError("err", request=req, response=httpx.Response(self.status_code))

        def json(self):
            return self._json

    class _FakeHttpClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            call_log.append(json)
            if len(call_log) == 1:
                return _FakeResp(400, "unknown field chat_template_kwargs reasoning_effort response_format")
            return _FakeResp(
                200,
                "ok",
                {
                    "usage": {"prompt_tokens": 100, "completion_tokens": 50, "completion_tokens_details": {"reasoning_tokens": 5}},
                    "choices": [{"message": {"content": '{"pros_en": ["Fast"]}'}}],
                },
            )

    monkeypatch.setattr(httpx, "Client", _FakeHttpClient)
    parsed_q, meta_q = _call_sovereigneg_model(
        "qwen-plus",
        [{"role": "system", "content": "sys"}, {"role": "user", "content": "hi"}],
        base_url="https://llm.test/v1/",
        api_key="tok",
    )
    assert parsed_q == {"pros_en": ["Fast"]}
    assert meta_q["http_status"] == 200
    assert len(call_log) == 2

    # Bad JSON content branch
    class _BadJsonClient(_FakeHttpClient):
        def post(self, url, headers=None, json=None):
            return _FakeResp(200, "ok", {"usage": {}, "choices": [{"message": {"content": "not json at all"}}]})

    monkeypatch.setattr(httpx, "Client", _BadJsonClient)
    parsed_bad, meta_bad = SovereignEGClient().call(
        "claude-sonnet",
        [{"role": "user", "content": "hi"}],
        base_url="https://llm.test/v1",
        api_key="tok",
    )
    assert parsed_bad is None
    assert "JSON parse failed" in meta_bad["error"]
