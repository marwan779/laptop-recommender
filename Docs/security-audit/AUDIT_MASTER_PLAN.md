# Exhaustive Microservices Backend Security Audit — Master Plan

## 1. Architecture & Discovered Services
1. **`users-service`** (`services/users-service`, .NET 10 / ASP.NET Core Web API)
   - **Responsibilities**: User auth (JWT + refresh cookies), RBAC (`Admin` / `User`), wishlists, price/stock alert notifications, feedback reports, community pros/cons moderation, Hangfire background jobs (SMTP email & Slack webhooks), RabbitMQ consumer (`laptop.price.changed.event`) & publisher (`catalog.community_pro_con.approved`).
   - **Interfaces**: HTTP `:8080`, Postgres, Redis, RabbitMQ, SMTP, Slack Incoming Webhook.
2. **`catalog-service`** (`services/catalog-service`, Python 3.12 / FastAPI)
   - **Responsibilities**: Laptop catalog browse/search/detail, 14-column TOPSIS recommendations, scraping orchestration trigger, price history, OpenGraph `/share/` HTML & Pillow card generation, RabbitMQ outbox relay & consumer (`catalog.ready.event`, `prices.checked.event`, `reviews.enriched.event`, `catalog.community_pro_con.approved`), S3 object storage client.
   - **Interfaces**: HTTP `:8000`, Postgres, Redis, RabbitMQ, S3, HTTP calls to `scraper-service` & `ai-recommender-service`.
3. **`scraper-service`** (`services/scraper-service`, Python 3.12 / FastAPI)
   - **Responsibilities**: Store web scraping (Playwright/Chromium & HTTP), community review scraping (YouTube/Reddit/web), price monitor, S3 upload, Slack/Email reporting, RabbitMQ consumer/publisher.
   - **Interfaces**: HTTP `:8001` (container `:8000`), RabbitMQ, Redis, S3, external web targets, Slack/SMTP.
4. **`ai-recommender-service`** (`services/ai-recommender-service`, Python 3.12 / FastAPI)
   - **Responsibilities**: Prompt scoring (`/score-prompt`), LLM/NLP review enrichment, ChromaDB vector search, RabbitMQ consumer (`reviews.ready.event`), S3 read/write.
   - **Interfaces**: HTTP `:8002` (container `:8000`), RabbitMQ, Redis, S3, ChromaDB, HuggingFace/local models.
5. **Edge & Infrastructure**
   - `nginx/`: Reverse proxy `:80`, rate limiting (`limit_req`, `limit_conn`), UA bot filter, CORS, Cloudflare real-IP trust, `/docs`/`/openapi.json` IP allowlist.
   - `docker-compose.yml`: Exposes ports `80`, `3000`, `8000`, `8001`, `8002`, `8080`, `5672`, `15672`, `6379`.
   - `.github/workflows/`: `scraper_service_ci.yaml`, `deploy_scraper_service.yaml`, `dockerfile_security.rego`.

## 2. Investigation Assignments & Progress
- [x] Step 1: Initialize Persistent Audit State (`security-audit/`)
- [x] Step 2: `users-service` Deep Audit & NuGet Vulnerability Scan (`SEC-001`..`SEC-009`, `SERVICE_USERS_AUDIT.md`)
- [x] Step 3: `catalog-service` Deep Audit (`SEC-010`..`SEC-017`, `SERVICE_CATALOG_AUDIT.md`)
- [x] Step 4: `scraper-service` Deep Audit (`SEC-018`..`SEC-022`, `SERVICE_SCRAPER_AUDIT.md`)
- [x] Step 5: `ai-recommender-service` Deep Audit (`SEC-023`..`SEC-025`, `SERVICE_AI_RECOMMENDER_AUDIT.md`)
- [x] Step 6: Edge Gateway (`nginx`), Docker, CI/CD & Dependency Audit (`SEC-026`..`SEC-029`, `DEPENDENCY_SECURITY_REPORT.md`)
- [x] Step 7: Cross-Service Attack Paths & Final Executive Deliverables (`AUDIT_ATTACK_PATHS.md`, `EXECUTIVE_SECURITY_REPORT.md`, `AUDIT_COVERAGE.md`)
