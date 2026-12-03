# Service Security Audit Report — `scraper-service`

**Stack**: Python 3.12 / FastAPI + Playwright / Patchright + `curl_cffi` + `httpx` + `aio-pika` + Boto3 S3 + HuggingFace Transformers / ONNX Runtime + `yt-dlp`  
**Scope Audited**: Entrypoint (`app/main.py`), `APIKeyAuthMiddleware`, API Routes (`scrape.py`, `price_monitor.py`), Config Modules (`security_config.py`, `messaging_config.py`, `email_config.py`, `slack_config.py`, `sovereign_config.py`), Orchestrator, Price Monitor, Review Collectors (`YouTubeSearchService`, `YouTubeTranscriptService`, `CommunitiesReviewsCollector`, `ReviewCollectorService`), Messaging Consumer, Scrapers/Stores (`ScraplingEngine`, `asus.py`, `compumarts.py`, `sigma.py`), AI Fallback (`nuextract.py`, `gliner_onnx.py`), Email/Slack Notifiers, `Dockerfile`, and `requirements.txt`.

---

## 1. Security Architecture & Trust Boundaries

* **Authentication**: `APIKeyAuthMiddleware` (`app/api/middlewares/api_key_auth.py`) enforces default-deny `X-API-Key` authentication using `hmac.compare_digest` on all endpoints except `/health`, `/ready`, and `OPTIONS`, failing closed with HTTP `503` when `REQUIRE_API_KEY=true` and `SCRAPER_API_KEY` is blank.
* **Internal & External Trust Boundaries**:
  * **Inbound HTTP (`:8001` host -> `:8000` container)**: Called by `catalog-service` (and exposed on host port `8001` in `docker-compose.yml`).
  * **Inbound AMQP (`laptop_events`)**: Consumes `catalog.scrape.command`, `prices.check.command`, and `reviews.scrape.command` via `ScraperMessageConsumer` with Redis-backed inbox deduplication.
  * **Outbound Targets**: Scrapes external retail storefronts, YouTube (`yt-dlp` skip-download + `youtube-transcript-api`), community sites, SovereignEG LLM API, HuggingFace Hub, S3, SMTP, and Slack webhooks.

---

## 2. Inspected Attack Surfaces & Verification Summary

| Domain | Result | Key Observations |
| :--- | :--- | :--- |
| **Authentication Middleware** | **Strong Design (CORS Caveat)** | Default-deny `APIKeyAuthMiddleware` covers `/docs`, `/redoc`, `/api/v1/scrape`, and `/api/v1/price-monitor/check`; constant-time `hmac.compare_digest`; `503` when key unconfigured. However `CORSMiddleware` allows `allow_origins=["*"]` with `allow_credentials=True` and `/docs` is always registered. (`SEC-021`) |
| **Outbound HTTP & SSRF** | **High Finding** | `PriceCheckItem.product_url` accepts arbitrary URL strings with zero scheme/IP validation; `PriceMonitorService._check_single_item` executes `curl_cffi` `GET` requests directly against caller-supplied URLs and reflects `http_status`/`error_message`. (`SEC-018`) |
| **Filesystem / Path Handling** | **Medium Finding** | `ScrapeRequest.output_dir` is passed straight into `Path(request.output_dir)` (creating dirs and writing JSON caches/catalogs anywhere writable by `app` user, even when `upload_to_bucket=True`); `build_local_path(job_id, ...)` trusts `job_id` from RabbitMQ without path separator sanitization. (`SEC-019`) |
| **Email & Slack Notifications** | **Medium Finding** | `EmailService.send_email` invokes `smtplib.SMTP.starttls()` without `context=ssl.create_default_context()`, leaving SMTP `STARTTLS` unverified (`CERT_NONE`, `check_hostname=False` verified in Python 3.12 stdlib). Slack webhook enforces `https://`. (`SEC-020`) |
| **AI Models & Subprocess** | **Hardened (Pinning Gap)** | `NuExtractONNXFallbackExtractor` explicitly sets `trust_remote_code=False`; `yt-dlp` uses `skip_download=True` via Python library (no shell command strings); zero `subprocess`/`os.system`/`eval`/`pickle` sinks found. However HuggingFace downloads default to mutable `revision="main"`, and `messaging_config.py` defaults to `guest:guest`. (`SEC-022`) |
| **Container Runtime** | **Hardened** | `Dockerfile` creates and switches to non-root user `app` (`uid 10001`). `requirements.txt` uses unpinned `>=` ranges. |

---

## 3. Service Findings Index

* **SEC-018 (High)**: Unvalidated `product_url` Enabling SSRF via `POST /api/v1/price-monitor/check` & `prices.check.command` (`price_monitor/models.py`, `price_monitor/service.py`)
* **SEC-019 (Medium)**: Unrestricted Directory Creation & File Write via `output_dir` and `job_id` Path Traversal (`orchestrator.py`, `reviews/collector.py`)
* **SEC-020 (Medium)**: Unverified TLS Certificates on SMTP `STARTTLS` Connection (`common/email/service.py`)
* **SEC-021 (Medium)**: Overly Permissive CORS Policy (`allow_origins=["*"]` + `allow_credentials=True`) & Docs Exposed (`main.py`)
* **SEC-022 (Low)**: Mutable HuggingFace `"main"` Model Revisions & Default `guest:guest` Broker URL (`nuextract.py`, `gliner_onnx.py`, `messaging_config.py`)

*(Full finding details, line-level evidence, attack scenarios, and remediation steps are recorded in `security-audit/AUDIT_FINDINGS.md`.)*
