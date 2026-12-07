"""Unit tests for FastAPI routes and LaptopRecommenderService orchestration."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from fastapi.testclient import TestClient

from app.api import routes
from app.api.app import app
from app.api.schemas import IngestReviewsRequest
from app.domain.recommendation.topsis import CRITERIA_SEMANTIC_ANCHORS
from app.services.recommendation_service import LaptopRecommenderService


class _FakeCollection:
    def __init__(self, total: int = 4, split_empty: bool = False) -> None:
        self._total = total
        self._split_empty = split_empty

    def count(self) -> int:
        return self._total

    def get(self, where=None, include=None):
        if self._split_empty:
            return {"ids": []}
        pol = (where or {}).get("polarity")
        if pol == "pro":
            return {"ids": ["p1", "p2"]}
        if pol == "con":
            return {"ids": ["c1", "c2"]}
        return {"ids": []}

    def query(self, query_embeddings, n_results=1, where=None, include=None):
        pol = (where or {}).get("polarity")
        if pol == "pro":
            return {
                "metadatas": [[{"chassis_key": "k1", "matched_canonical_ids": "lap-1", "community_nlp_score": 78.0}]],
                "distances": [[0.15]],
                "documents": [["great battery life"]],
            }
        return {
            "metadatas": [[{"chassis_key": "k1", "matched_canonical_ids": "lap-1", "community_nlp_score": 78.0}]],
            "distances": [[0.85]],
            "documents": [["plastic bottom"]],
        }


def _make_sample_laptop(cid: str = "lap-1", price: float = 42000.0) -> dict:
    from app.domain.metrics import compute_laptop_metrics
    from app.domain.recommendation import apply_persona_scores_to_catalog
    from tests.test_recommendation_and_metrics_domain import _sample_laptop

    lap = _sample_laptop(cid=cid, price_egp=price)
    lap["derived_metrics"] = compute_laptop_metrics(lap)
    return apply_persona_scores_to_catalog({"laptops": [lap]})["laptops"][0]


def _fresh_service(tmp_path: Path) -> LaptopRecommenderService:
    LaptopRecommenderService._instance = None
    svc = LaptopRecommenderService(
        chroma_dir=str(tmp_path / "missing_chroma"),
        catalog_fallback_path=str(tmp_path / "missing_cat.json"),
        reviews_fallback_path=str(tmp_path / "missing_rev.json"),
    )
    return svc


def test_recommendation_service_polarity_counts_and_dual_query(tmp_path: Path) -> None:
    svc = _fresh_service(tmp_path)
    try:
        assert svc._get_polarity_counts() == (0, 0)

        svc.collection = _FakeCollection(total=0)
        assert svc._get_polarity_counts() == (0, 0)

        svc.collection = _FakeCollection(total=6, split_empty=True)
        assert svc._get_polarity_counts() == (3, 3)

        svc.collection = _FakeCollection(total=4, split_empty=False)
        svc._cached_collection_count = -1
        assert svc._get_polarity_counts() == (2, 2)

        def fake_emb(texts):
            return [[0.5, 0.2, 0.1] for _ in texts]

        svc.query_emb_fn = fake_emb
        svc.anchor_matrix = np.ones((len(CRITERIA_SEMANTIC_ANCHORS), 3), dtype=float)
        svc._cached_dual_query.cache_clear()

        prompt_res = svc.score_prompt("quiet coding laptop with 16gb ram")
        assert "lap-1" in prompt_res["adjusted_nlp_scores"]
        assert prompt_res["parsed_constraints"]["min_ram_gb"] == 16

        empty_res = svc.score_prompt("   ")
        assert empty_res["adjusted_nlp_scores"] == {}
        assert empty_res["nlp_dynamic_weight"] == 0.10

        svc._reviews_by_cid = {"lap-2": {"community_nlp_score": 81.0}}
        rec = svc.recommend(
            laptops=[_make_sample_laptop("lap-1"), _make_sample_laptop("lap-2", price=45000.0)],
            max_budget_egp=120000.0,
            persona="balanced",
            user_text_prompt="great battery and thermals for coding",
            top_k=2,
            include_workloads=True,
        )
        assert rec["status"] == "OK"
        assert len(rec["results"]) == 2
        assert rec["chroma_nlp_metadata"]["adjusted_count"] >= 1
    finally:
        LaptopRecommenderService._instance = None


def test_recommendation_service_refresh_reviews_state(tmp_path: Path, monkeypatch) -> None:
    svc = _fresh_service(tmp_path)
    try:
        chroma_dir = tmp_path / "chroma_dir"
        chroma_dir.mkdir()
        svc.query_emb_fn = lambda texts: [[0.1, 0.2] for _ in texts]

        fake_client = SimpleNamespace(get_collection=lambda name, embedding_function: _FakeCollection(total=4))
        monkeypatch.setitem(sys.modules, "chromadb", SimpleNamespace(PersistentClient=lambda path: fake_client))

        svc.refresh_reviews_state(
            chroma_dir=str(chroma_dir),
            reviews_payload={
                "chassis_reviews": [
                    {
                        "chassis_key": "k1",
                        "matched_canonical_ids": ["lap-9"],
                        "community_nlp_score": 83.0,
                        "aspect_scores": {"thermals_score": 80.0},
                        "clean_profile_lists": {"pros_en": ["Cool"], "cons_en": []},
                    }
                ]
            },
        )
        assert "lap-9" in svc._reviews_by_cid
        assert svc.collection is not None
    finally:
        LaptopRecommenderService._instance = None


def test_routes_score_prompt_and_recommend_and_ingest_errors(tmp_path: Path, monkeypatch) -> None:
    from app.api.dependencies import verify_admin_ingest_key
    from app.core.security_config import SecuritySettings, get_security_settings

    svc = _fresh_service(tmp_path)
    svc._cached_catalog = [_make_sample_laptop("lap-1")]
    monkeypatch.setattr(routes, "_service", svc)
    app.dependency_overrides[get_security_settings] = lambda: SecuritySettings(
        ai_recommender_api_key="test-secret",
        require_api_key=True,
    )
    app.dependency_overrides[verify_admin_ingest_key] = lambda: None

    try:
        client = TestClient(app)

        r_score = client.post(
            "/score-prompt",
            json={"user_text_prompt": "gaming laptop rtx"},
            headers={"X-API-Key": "test-secret"},
        )
        assert r_score.status_code == 200
        assert "adjusted_nlp_scores" in r_score.json()
        assert isinstance(r_score.json()["parsed_constraints"], dict)

        r_rec = client.post(
            "/recommend",
            json={"max_budget_egp": 120000, "persona": "balanced", "top_k": 5},
            headers={"X-API-Key": "test-secret"},
        )
        assert r_rec.status_code == 200
        assert r_rec.json()["status"] == "OK"

        # Path traversal outside approved root -> 400
        r_bad = client.post(
            "/ingest-reviews",
            json={"reviews_path": "../../etc/passwd"},
            headers={"X-API-Key": "test-secret"},
        )
        assert r_bad.status_code == 400

        # Non-existent file inside approved root -> 404
        r_missing = client.post(
            "/ingest-reviews",
            json={"reviews_path": "data/does_not_exist_reviews_12345.json"},
            headers={"X-API-Key": "test-secret"},
        )
        assert r_missing.status_code == 404
    finally:
        app.dependency_overrides.clear()
        LaptopRecommenderService._instance = None


def test_run_ingest_sync_formats_with_mocked_pipeline(tmp_path: Path, monkeypatch) -> None:
    svc = _fresh_service(tmp_path)
    monkeypatch.setattr(routes, "_service", svc)
    monkeypatch.setattr(routes, "SERVICE_ROOT", tmp_path)

    cat_path = tmp_path / "catalog.json"
    cat_path.write_text(json.dumps({"laptops": [_make_sample_laptop("lap-1")]}), encoding="utf-8")
    rev_path = tmp_path / "reviews.json"
    chroma_dir = tmp_path / "chroma_reviews_db"
    chroma_dir.mkdir()

    import app.services.reviews_audit_service as audit_mod
    import app.services.reviews_enrichment_service as enrich_mod
    import app.services.reviews_ingestion_service as ingest_mod

    def fake_enrich(payload_or_path, catalog_path, mode, force, output_path):
        Path(output_path).write_text(json.dumps({"laptops": []}), encoding="utf-8")
        return {}, {"detected_format": "format_a_raw", "enriched_count": 1}

    def fake_audit(reviews_in, catalog_in, dedup_out, tasks_md_out):
        Path(dedup_out).write_text(json.dumps({"chassis_reviews": []}), encoding="utf-8")

    def fake_build(reviews_json_path, catalog_json_path, chroma_dir, model_name, recalibrate_first, auto_enrich):
        return {
            "indexed_documents_count": 12,
            "updated_laptops_count": 1,
            "profiles_by_canonical_id": {"lap-1": {"community_nlp_score": 78.0}},
        }

    monkeypatch.setattr(enrich_mod, "enrich_reviews_dataset", fake_enrich)
    monkeypatch.setattr(audit_mod, "run_audit_and_dedup", fake_audit)
    monkeypatch.setattr(ingest_mod, "build_chroma_reviews_db", fake_build)
    monkeypatch.setitem(
        sys.modules,
        "chromadb",
        SimpleNamespace(
            PersistentClient=lambda path: SimpleNamespace(
                get_collection=lambda name, embedding_function: _FakeCollection(total=2)
            )
        ),
    )

    # 1) Format A raw payload inline
    req_a = IngestReviewsRequest(
        reviews_path="reviews.json",
        catalog_path="catalog.json",
        chroma_dir="chroma_reviews_db",
        raw_reviews_payload={"laptops": [{"title": "X", "reviews": ["good"]}]},
        enrich_raw=True,
        include_profiles=True,
    )
    res_a = routes._run_ingest_sync(req_a)
    assert res_a["status"] == "ok"
    assert res_a["indexed_documents_count"] == 12
    assert "profiles_by_canonical_id" in res_a

    # 2) Format B2 deduplicated file on disk
    rev_path.write_text(json.dumps({"chassis_reviews": [{"chassis_key": "k1"}]}), encoding="utf-8")
    req_b2 = IngestReviewsRequest(
        reviews_path="reviews.json",
        catalog_path="catalog.json",
        chroma_dir="chroma_reviews_db",
    )
    res_b2 = routes._run_ingest_sync(req_b2)
    assert res_b2["detected_format"] == "format_b2_deduplicated"
    LaptopRecommenderService._instance = None
