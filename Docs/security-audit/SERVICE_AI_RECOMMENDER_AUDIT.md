# Service Security Audit Report — `ai-recommender-service`

**Stack**: Python 3.12 / FastAPI + PyTorch + SentenceTransformers (`jinaai/jina-embeddings-v3`) + ChromaDB + `aio-pika` + Boto3 S3 + SovereignEG HTTP Client  
**Scope Audited**: API Entrypoint (`app/api/app.py`), `APIKeyAuthMiddleware`, Auth Dependencies, Routes (`routes.py`) & Schemas (`schemas.py`), Security & Messaging Configs, Vector & Embedding Adapters (`chroma_repository.py`, `jina_embedder.py`), Enrichment & Pipeline Services (`reviews_pipeline_service.py`, `recommendation_service.py`, `sovereigneg_client.py`, `delta_cache_repository.py`), Messaging Consumer, `Dockerfile`, and `requirements.txt`.

---

## 1. Security Architecture & Trust Boundaries

* **Authentication**: `APIKeyAuthMiddleware` (`app/api/middlewares/api_key_auth.py`) enforces `X-API-Key` validation using `hmac.compare_digest` on all routes except `/health` (`DEFAULT_PUBLIC_PATHS = {"/health"}`), returning HTTP `503` when `REQUIRE_API_KEY=true` and `AI_RECOMMENDER_API_KEY` is blank. No `CORSMiddleware` is mounted (limiting direct browser cross-origin calls).
* **Authorization Granularity**: A single shared static API key (`AI_RECOMMENDER_API_KEY`) grants access both to inference endpoints (`POST /score-prompt`, `POST /recommend`) and administrative filesystem/database mutation endpoints (`POST /ingest-reviews`).
* **Internal & External Trust Boundaries**:
  * **Inbound HTTP (`:8002` host -> `:8000` container)**: Called by `catalog-service` (`/score-prompt`) and published on host port `8002` in `docker-compose.yml`.
  * **Inbound AMQP (`laptop_events`)**: Consumes `reviews.ready.event` via `AIRecommenderMessageConsumer`, pulls raw review JSON from S3, enriches via SovereignEG LLM API, upserts ChromaDB, and emits `reviews.enriched.event`.

---

## 2. Inspected Attack Surfaces & Verification Summary

| Domain | Result | Key Observations |
| :--- | :--- | :--- |
| **API Auth & Privilege Separation** | **Critical / Architectural** | Single `X-API-Key` protects both inference (`/score-prompt`) and destructive/filesystem-mutating `/ingest-reviews`; `POST /ingest-reviews` allows caller-specified `reviews_path`, `catalog_path`, and `chroma_dir` with zero directory confinement. (`SEC-023`) |
| **ML Model Supply Chain** | **High Finding** | `JinaV3EmbeddingFunction` and `Dockerfile` load `jinaai/jina-embeddings-v3` with `trust_remote_code=True` and NO immutable commit revision pin (`revision="<sha>"`). (`SEC-024`) |
| **Input Validation & Health Telemetry** | **Low Findings** | Unauthenticated `/health` discloses internal model/ChromaDB telemetry & `process_ram_mb`; `user_text_prompt` lacks `max_length`; `messaging_config.py` defaults to `guest:guest`. (`SEC-025`) |
| **Code Execution Sinks** | **No Other RCE Sinks** | Zero `subprocess`, `os.system`, `eval`, `exec`, `pickle`, `yaml.load`, or raw SQL queries found across `app/`. All ChromaDB queries use dictionary `where={"polarity": ...}` filters. |
| **Container Runtime** | **Hardened** | `Dockerfile` uses dedicated non-root `app` user (`uid 10001`), sets `HF_HUB_OFFLINE=1` & `TRANSFORMERS_OFFLINE=1` in runtime stage, and runs as single worker. `requirements.txt` uses unpinned `>=` ranges. |

---

## 3. Service Findings Index

* **SEC-023 (Critical)**: Unrestricted Filesystem Paths & Live ChromaDB Replacement via `POST /ingest-reviews` (`routes.py`, `schemas.py`)
* **SEC-024 (High)**: Supply-Chain Code Execution Risk via `trust_remote_code=True` Without Commit Pinning (`jina_embedder.py`, `Dockerfile`)
* **SEC-025 (Low)**: Detailed Operational Telemetry on Public `/health`, Unbounded `user_text_prompt`, and Default Broker Creds (`routes.py`, `schemas.py`, `messaging_config.py`)

*(Full finding details, line-level evidence, attack scenarios, and remediation steps are recorded in `security-audit/AUDIT_FINDINGS.md`.)*
