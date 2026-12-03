# Service Security Audit Report — `catalog-service`

**Stack**: Python 3.12 / FastAPI + SQLAlchemy Async (`asyncpg`) + Redis + RabbitMQ (`aio-pika`) + Boto3 S3 + Pillow  
**Scope Audited**: Entrypoint (`app/main.py`), Routes (`catalog.py`, `recommendations.py`, `scraping.py`, `share.py`, `health.py`), Anti-Scraping & Nonce Dependencies, Middlewares, Application Services, Repositories, Storage/Messaging Adapters, Configuration, `Dockerfile`, and `requirements.txt`.

---

## 1. Security Architecture & Trust Boundaries

* **Authentication & Authorization**: `catalog-service` implements **no user/admin authentication middleware**. It relies on behavioral anti-scraping (`app/api/dependencies/anti_scraping.py`) and optional HMAC request nonces (`verify_recommendation_nonce`) on selected endpoints, while exposing administrative scraping and review-ingestion endpoints (`/api/v1/scraping/*`) unauthenticated.
* **Internal & External Trust Boundaries**:
  * **Inbound HTTP (`:8000`)**: Exposed via Nginx (`/api/v1/laptops`, `/api/v1/recommendations`, `/share/`) AND directly published on host port `8000` in `docker-compose.yml`.
  * **Outbound Service Calls**: `HttpAIRecommenderClient` (`ai-recommender-service` with `X-API-Key`), `ScraperClientService` (`scraper-service` with `X-API-Key`), `ShareService.get_og_image` (fetches `detail.thumbnail_url` via `httpx` with `follow_redirects=True`).
  * **Event Broker & Persistence**: Publishes commands via Postgres Transactional Outbox -> RabbitMQ (`laptop_events`) and consumes `catalog.*` / `prices.*` / `reviews.*` events with inbox idempotency.

---

## 2. Inspected Attack Surfaces & Verification Summary

| Domain | Result | Key Observations |
| :--- | :--- | :--- |
| **Administrative Endpoints** | **Critical Finding** | All `/api/v1/scraping/*` endpoints (`trigger`, `pointers`, `logs`, `reviews/trigger`, `reviews/ingest`) have zero auth; `reviews/ingest` passes caller `source_path` directly to `Path(source_path)` when `from_s3=False`. (`SEC-010`) |
| **HTML / OpenGraph Rendering** | **High Finding** | `share.py` trusts `X-Forwarded-Host`/`X-Forwarded-Proto`; `og_card.py` interpolates `meta["redirect_url"]!r` inside `<script>` without `</script>` escaping or URI scheme check -> Reflected XSS & Open Redirect. (`SEC-011`) |
| **Anti-Scraping & Nonce Controls** | **High Finding** | Legacy routes (`/catalog/laptops*`, `/recommendations/recommend`) omit anti-scraping & nonce dependencies; `ResponseCacheMiddleware` runs before nonce verification; `_extract_client_ip` trusts spoofable `CF-Connecting-IP`/`X-Real-IP`; nonce off by default with hardcoded secret. (`SEC-012`) |
| **CORS & Middleware** | **Medium Findings** | `allow_origins=["*"]` with `allow_credentials=True`; `X-Cache-Key` exposed; unbounded `request.body()` buffering on `/recommendations`. (`SEC-013`, `SEC-015`) |
| **Outbound HTTP / SSRF** | **Medium Finding** | `ShareService.get_og_image` fetches `thumbnail_url` with `follow_redirects=True` and no private-IP/SSRF filtering. (`SEC-014`) |
| **SQL Injection & Queries** | **Parameterized (Low DoS)** | All SQLAlchemy statements use bound parameters (`select`, ORM columns); however `search` `LIKE` filter does not escape `%`/`_` wildcards. (`SEC-017`) |
| **Error Handling & Config** | **Low Finding** | `/health` exposes raw DB exception messages; `debug=True`, `environment="development"`, and default local creds in `Settings`. (`SEC-016`) |
| **Container Runtime** | **Hardened** | `Dockerfile` uses dedicated non-root `app` user (`uid 10001`). Dependency ranges in `requirements.txt` are unpinned (`>=`). |

---

## 3. Service Findings Index

* **SEC-010 (Critical)**: Unauthenticated Scraping/Ingestion Admin Endpoints & Arbitrary Local File Read (`scraping.py`, `review_intelligence_service.py`)
* **SEC-011 (High)**: Reflected XSS & Host-Header Open Redirect in `/share/{laptop_id}` (`share.py`, `og_card.py`)
* **SEC-012 (High)**: Anti-Scraping & Recommendation Nonce Bypass via Hidden Legacy Aliases + Spoofable IP Headers (`catalog.py`, `recommendations.py`, `anti_scraping.py`, `config.py`)
* **SEC-013 (Medium)**: Overly Permissive CORS Policy (`allow_origins=["*"]` + `allow_credentials=True`) (`main.py`)
* **SEC-014 (Medium)**: Unfiltered Outbound HTTP Request / SSRF Risk in OG Thumbnail Fetcher (`share_service.py`)
* **SEC-015 (Medium)**: Internal Cache Key Exposure & Unbounded Body Hashing in `ResponseCacheMiddleware` (`response_cache.py`)
* **SEC-016 (Low)**: Raw Exception Disclosure on `/health` & Development/Credential Defaults (`health.py`, `config.py`)
* **SEC-017 (Low)**: Unescaped SQL `LIKE` Wildcards in Catalog Search (`laptop_repository.py`)

*(Full finding details, line-level evidence, attack scenarios, and remediation steps are recorded in `security-audit/AUDIT_FINDINGS.md`.)*
