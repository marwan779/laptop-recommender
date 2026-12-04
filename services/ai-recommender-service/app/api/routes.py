"""FastAPI routes for recommendations, health and review ingestion."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

import psutil
from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import verify_admin_ingest_key
from app.api.schemas import IngestReviewsRequest, RecommendRequest, ScorePromptRequest
from app.domain.security.path_guard import resolve_confined_chroma_dir, resolve_confined_json_path
from app.infrastructure.chroma_repository import COLLECTION_NAME, CHROMA_DEFAULT_DIR
from app.infrastructure.jina_embedder import EMBED_DIM, MODEL_NAME
from app.services.recommendation_service import (
    LaptopRecommenderService,
    get_recommendation_service,
)

os.environ.setdefault("HF_HUB_OFFLINE", "1")

router = APIRouter()

_service: Optional[LaptopRecommenderService] = None


def _get_service() -> LaptopRecommenderService:
    global _service
    if _service is None:
        _service = get_recommendation_service().recommender
    return _service


def health() -> Dict[str, Any]:
    svc = _get_service()
    proc = psutil.Process(os.getpid())
    ram_mb = round(proc.memory_info().rss / (1024.0 * 1024.0), 1)
    doc_count = svc.collection.count() if svc.collection is not None else 0
    cache_info = svc._cached_dual_query.cache_info()
    return {
        "status": "ok" if (svc.query_emb_fn is not None and svc.collection is not None) else "degraded",
        "model_name": MODEL_NAME,
        "embedding_dim": EMBED_DIM,
        "model_loaded": svc.query_emb_fn is not None,
        "chroma_collection_name": COLLECTION_NAME,
        "chroma_document_count": doc_count,
        "catalog_laptops_count": len(svc._cached_catalog or []),
        "lru_cache_info": {
            "hits": cache_info.hits,
            "misses": cache_info.misses,
            "maxsize": cache_info.maxsize,
            "currsize": cache_info.currsize,
        },
        "process_ram_mb": ram_mb,
    }


def recommend(
    max_budget_egp: float = 300000.0,
    min_budget_egp: Optional[float] = None,
    persona: str = "balanced",
    user_text_prompt: Optional[str] = None,
    min_ram_gb: Optional[int] = None,
    min_storage_gb: Optional[int] = None,
    require_dgpu: Optional[bool] = None,
    brand_filter: Optional[List[str]] = None,
    custom_weights: Optional[Dict[str, float]] = None,
    top_k: int = 10,
    include_workloads: bool = True,
    candidate_laptops: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    svc = _get_service()
    return svc.recommend(
        laptops=candidate_laptops,
        max_budget_egp=max_budget_egp,
        min_budget_egp=min_budget_egp,
        persona=persona,
        user_text_prompt=user_text_prompt,
        min_ram_gb=min_ram_gb,
        min_storage_gb=min_storage_gb,
        require_dgpu=require_dgpu,
        brand_filter=brand_filter,
        custom_weights=custom_weights,
        top_k=top_k,
        include_workloads=include_workloads,
    )


def score_prompt(user_text_prompt: Optional[str] = "") -> Dict[str, Any]:
    svc = _get_service()
    return svc.score_prompt(user_text_prompt=user_text_prompt)


@router.get("/health")
async def health_check() -> Dict[str, Any]:
    _get_service()
    return await asyncio.to_thread(health)


@router.post("/score-prompt")
async def score_prompt_endpoint(req: ScorePromptRequest) -> Dict[str, Any]:
    _get_service()
    return await asyncio.to_thread(score_prompt, user_text_prompt=req.user_text_prompt)


@router.post("/recommend")
async def recommend_laptops(req: RecommendRequest) -> Dict[str, Any]:
    _get_service()
    return await asyncio.to_thread(
        recommend,
        max_budget_egp=req.max_budget_egp,
        min_budget_egp=req.min_budget_egp,
        persona=req.persona,
        user_text_prompt=req.user_text_prompt,
        min_ram_gb=req.min_ram_gb,
        min_storage_gb=req.min_storage_gb,
        require_dgpu=req.require_dgpu,
        brand_filter=req.brand_filter,
        custom_weights=req.custom_weights,
        top_k=req.top_k,
        include_workloads=req.include_workloads,
        candidate_laptops=req.candidate_laptops,
    )


SERVICE_ROOT = Path(__file__).resolve().parents[2]


def _run_ingest_sync(req: IngestReviewsRequest) -> Dict[str, Any]:
    from app.domain.enrichment.chunking import detect_reviews_format
    from app.services.reviews_audit_service import run_audit_and_dedup
    from app.services.reviews_enrichment_service import enrich_reviews_dataset
    from app.services.reviews_ingestion_service import build_chroma_reviews_db

    safe_reviews_path = resolve_confined_json_path(req.reviews_path, SERVICE_ROOT)
    safe_catalog_path = resolve_confined_json_path(req.catalog_path, SERVICE_ROOT)
    safe_chroma_dir = resolve_confined_chroma_dir(req.chroma_dir, SERVICE_ROOT)

    if req.raw_reviews_payload is not None:
        payload = req.raw_reviews_payload
    else:
        if not safe_reviews_path.exists():
            raise FileNotFoundError("Reviews file not found in approved directory.")
        with open(safe_reviews_path, "r", encoding="utf-8") as f:
            payload = json.load(f)

    detected_format = detect_reviews_format(payload)
    enrichment_summary: Optional[Dict[str, Any]] = None
    target_dedup_path = str(safe_reviews_path)

    if detected_format == "format_b2_deduplicated":
        if req.raw_reviews_payload is not None:
            safe_reviews_path.parent.mkdir(parents=True, exist_ok=True)
            with open(safe_reviews_path, "w", encoding="utf-8") as f:
                json.dump(payload, f, indent=2, ensure_ascii=False)
    else:
        src_p = safe_reviews_path
        if req.raw_reviews_payload is None:
            target_dedup_path = str(src_p.with_suffix(".deduplicated.json"))

        b1_path = src_p.with_suffix(".enriched_b1.json")
        if (detected_format == "format_a_raw" or req.force_reenrich) and req.enrich_raw:
            _, enrichment_summary = enrich_reviews_dataset(
                payload_or_path=payload,
                catalog_path=str(safe_catalog_path),
                mode=req.enricher_mode,
                force=req.force_reenrich,
                output_path=str(b1_path),
            )
            b1_input_path = str(b1_path)
        else:
            enrichment_summary = {
                "detected_format": detected_format,
                "total_chassis": len(payload.get("laptops", [])),
                "enriched_count": 0,
                "skipped_reason": (
                    "Already enriched Format B1"
                    if detected_format == "format_b1_enriched"
                    else "enrich_raw=False"
                ),
            }
            if req.raw_reviews_payload is not None:
                b1_path.parent.mkdir(parents=True, exist_ok=True)
                with open(b1_path, "w", encoding="utf-8") as f:
                    json.dump(payload, f, indent=2, ensure_ascii=False)
                b1_input_path = str(b1_path)
            else:
                b1_input_path = str(safe_reviews_path)

        tasks_md_out = str(Path(target_dedup_path).with_name("youtube_gap_tasks.md"))
        run_audit_and_dedup(
            reviews_in=b1_input_path,
            catalog_in=str(safe_catalog_path),
            dedup_out=target_dedup_path,
            tasks_md_out=tasks_md_out,
        )

    if not Path(target_dedup_path).exists():
        raise FileNotFoundError("Processed reviews file not found in approved directory.")

    summary = build_chroma_reviews_db(
        reviews_json_path=target_dedup_path,
        catalog_json_path=str(safe_catalog_path),
        chroma_dir=str(safe_chroma_dir),
        model_name=MODEL_NAME,
        recalibrate_first=req.recalibrate_first,
        auto_enrich=False,
    )

    # Refresh in-memory catalog, deduplicated reviews lookup, ChromaDB collection handle, and clear LRU query cache
    import chromadb

    svc = _get_service()
    if safe_catalog_path.exists():
        with open(safe_catalog_path, "r", encoding="utf-8") as f:
            svc._cached_catalog = json.load(f).get("laptops", [])
    svc._load_reviews_lookup(target_dedup_path)
    client = chromadb.PersistentClient(path=str(safe_chroma_dir))
    svc.collection = client.get_collection(
        name=COLLECTION_NAME,
        embedding_function=svc.query_emb_fn,
    )
    svc._cached_collection_count = -1
    if hasattr(svc, "_get_polarity_counts"):
        svc._get_polarity_counts()
    svc._cached_dual_query.cache_clear()

    resp: Dict[str, Any] = {
        "status": "ok",
        "detected_format": detected_format,
        "enrichment_summary": enrichment_summary,
        "effective_reviews_path": target_dedup_path,
        "indexed_documents_count": summary["indexed_documents_count"],
        "updated_laptops_count": summary["updated_laptops_count"],
        "chroma_collection_name": COLLECTION_NAME,
    }
    if req.include_profiles:
        resp["profiles_by_canonical_id"] = summary["profiles_by_canonical_id"]
    return resp


@router.post("/ingest-reviews", dependencies=[Depends(verify_admin_ingest_key)])
async def ingest_reviews(req: IngestReviewsRequest) -> Dict[str, Any]:
    try:
        return await asyncio.to_thread(_run_ingest_sync, req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
