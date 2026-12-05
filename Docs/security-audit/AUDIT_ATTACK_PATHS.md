# Cross-Service Attack Paths & Systemic Security Risks

This document maps realistic multi-step, cross-service exploitation chains identified by correlating vulnerabilities across the edge gateway, container orchestration, message broker, and all four backend microservices.

---

## Attack Path 1: Unauthenticated Public Scraper Trigger -> Catalog Poisoning & Local File Probe
**Chain**: Edge Gateway (`SEC-027`) -> `catalog-service` (`SEC-010`) -> RabbitMQ (`laptop_events`) -> `scraper-service` (`SEC-019`) -> `ai-recommender-service` (`SEC-023`) -> `catalog-service` PostgreSQL  
**Severity**: **Critical**

1. **Entry**: External attacker sends `POST /api/v1/scraping/reviews/ingest` (or `POST /api/v1/scraping/trigger`) through Nginx `:80` (`location /api/` proxies `/api/v1/scraping/*` directly to `catalog_backend` with zero auth — `SEC-027`, `SEC-010`) or directly to host port `8000` (`SEC-026`).
2. **Impact on `catalog-service`**:
   - Probing `source_path` with `from_s3=false` reveals local container file existence (`404` vs `500` vs `200`).
   - Triggering `/trigger` queues heavy Playwright crawls & email alerts.
   - Injecting crafted review JSON overwrites `community_nlp_score`, pros/cons, and aspect scores across catalog laptops in PostgreSQL.

---

## Attack Path 2: Unauthenticated Broker (`5672`) Access -> SSRF, Path Write, Email Phishing/Spam, & Catalog Tampering
**Chain**: Exposed RabbitMQ (`SEC-026`) -> `users-service`, `scraper-service` (`SEC-018`, `SEC-019`), `ai-recommender-service`, `catalog-service`  
**Severity**: **Critical**

1. **Entry**: Attacker connects directly to host-published RabbitMQ port `5672` (or management UI `15672`) using hardcoded `guest:guest` credentials (`SEC-026`).
2. **Cross-Service Fan-Out**:
   - **To `scraper-service`**: Publishing `prices.check.command` with internal URLs forces `PriceMonitorService` (`SEC-018`) to probe internal services/metadata and emit results back onto `laptop_events` (`prices.checked.event`), while injecting `reviews.scrape.command` with path traversal `job_id` writes files outside `LOCAL_REVIEWS_DIR` (`SEC-019`).
   - **To `users-service`**: Publishing spoofed `laptop.price.changed.event` messages triggers `LaptopPriceChangedConsumerProcessor`, persisting deceptive notifications and dispatching HTML emails (via Hangfire) to all users watching targeted laptops (`SEC-001`, `SEC-026`).
   - **To `catalog-service`**: Publishing spoofed `catalog.community_pro_con.approved` injects unmoderated pros/cons directly into `laptop_community_pros_cons`.

---

## Attack Path 3: Share Endpoint Reflected XSS -> Credential Theft & Ngrok Credentialed CORS Abuse
**Chain**: `catalog-service` `/share/{laptop_id}` (`SEC-011`) + Nginx Ngrok CORS (`SEC-027`) + `users-service` Auth (`SEC-004`, `SEC-002`)  
**Severity**: **High**

1. **Entry**: Victim visits crafted `/share/<laptop_id>` link with `X-Forwarded-Host: x</script><script>...</script>` (e.g., via proxy/direct `:8000`) or `X-Forwarded-Proto: javascript`, breaking out of `<script>window.location.replace({meta["redirect_url"]!r});</script>` (`SEC-011`), or is lured to a malicious `*.ngrok-free.app` page allowed with `Access-Control-Allow-Credentials: true` (`SEC-027`).
2. **Impact**: Arbitrary JavaScript in browser origin interacts with authenticated `users-service` endpoints via credentialed CORS (`Access-Control-Allow-Credentials: true`), reads user wishlist/notifications/profile, or abuses weak CSRF origin checks on `POST /api/v1/users/auth/refresh` / `/logout` (`SEC-004`).

---

## Attack Path 4: Full Gateway Rate-Limit & Anti-Scraping Bypass -> Automated Catalog Extraction & Auth Brute Force
**Chain**: Exposed Backend Ports (`SEC-026`) / Hidden Legacy Routes (`SEC-012`, `SEC-027`) -> `users-service` (`SEC-002`) & `catalog-service`  
**Severity**: **High**

1. **Entry**: Attacker bypasses Nginx `5r/m`, `10r/m`, and `30r/m` rate limits either by hitting `:8080`/`:8000` directly (`SEC-026`) or using hidden aliases `/api/v1/catalog/laptops*` & `/api/v1/recommendations/recommend` via Nginx `:80` (`SEC-012`, `SEC-027`), or spoofing `CF-Connecting-IP`/`X-Forwarded-For` (`SEC-003`, `SEC-012`).
2. **Impact**: Complete unthrottled catalog enumeration, TOPSIS/AI compute exhaustion, and unlimited credential stuffing against known admin identifier `marwanmohamed3337@gmail.com` (`SEC-005`, `SEC-002`).
