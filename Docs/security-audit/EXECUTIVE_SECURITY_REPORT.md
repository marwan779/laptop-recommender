# Executive Microservices Security Audit Report

**Audit Date**: 2026-12-03  
**Scope**: Full-stack read-only security audit of `users-service` (.NET 10), `catalog-service` (FastAPI), `scraper-service` (FastAPI), `ai-recommender-service` (FastAPI), `nginx/` edge gateway, `docker-compose.yml`, `.github/workflows/`, `dockerfile_security.rego`, and package manifests.  
**Constraint Adherence**: Strictly read-only — zero edits to application source code, configs, Dockerfiles, or workflows; no secret `.env` contents read or exposed; no `git commit` or `git push`.

---

## 1. Executive Assessment

The backend demonstrates strong structural separation (Clean Architecture repositories, parameterized SQL/ORM queries, transactional outbox/inbox idempotency, constant-time `hmac.compare_digest` inter-service API keys on `scraper-service` and `ai-recommender-service`, and `WebUtility.HtmlEncode` / `html.escape` on most email and OG templates). However, **3 Critical** and **8 High** severity vulnerabilities—concentrated around exposed internal infrastructure, unauthenticated administrative endpoints, unsafe file path handling, SSRF, XSS, and weak environment defaults—create immediate risk of unauthorized system control, data poisoning, and cross-service exploitation.

### Severity Breakdown (29 Verified Findings)
| Severity | Count | Key Finding IDs |
| :--- | :---: | :--- |
| **Critical** | **3** | `SEC-010`, `SEC-023`, `SEC-026` *(plus cross-service chains in `AUDIT_ATTACK_PATHS.md`)* |
| **High** | **8** | `SEC-001`, `SEC-002`, `SEC-008`, `SEC-011`, `SEC-012`, `SEC-018`, `SEC-024`, `SEC-027` |
| **Medium** | **12** | `SEC-003`, `SEC-004`, `SEC-005`, `SEC-009`, `SEC-013`, `SEC-014`, `SEC-015`, `SEC-019`, `SEC-020`, `SEC-021`, `SEC-028`, `SEC-029` |
| **Low** | **6** | `SEC-006`, `SEC-007`, `SEC-016`, `SEC-017`, `SEC-022`, `SEC-025` |
| **Total** | **29** | `SEC-001` through `SEC-029` |

---

## 2. Service Risk Matrix & Report Index

| Service / Layer | Critical | High | Medium | Low | Detailed Report |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`users-service`** (.NET 10) | 0 | 3 | 4 | 2 | `security-audit/SERVICE_USERS_AUDIT.md` |
| **`catalog-service`** (Python/FastAPI) | 1 | 2 | 3 | 2 | `security-audit/SERVICE_CATALOG_AUDIT.md` |
| **`scraper-service`** (Python/FastAPI) | 0 | 1 | 3 | 1 | `security-audit/SERVICE_SCRAPER_AUDIT.md` |
| **`ai-recommender-service`** (Python/ML) | 1 | 1 | 0 | 1 | `security-audit/SERVICE_AI_RECOMMENDER_AUDIT.md` |
| **Edge Gateway, Compose, CI/CD & Deps** | 1 | 1 | 2 | 0 | `security-audit/DEPENDENCY_SECURITY_REPORT.md` & `AUDIT_FINDINGS.md` |
| **Cross-Service Attack Paths** | — | — | — | — | `security-audit/AUDIT_ATTACK_PATHS.md` |
| **Full Evidence Register** | **3** | **8** | **12** | **6** | `security-audit/AUDIT_FINDINGS.md` |

---

## 3. Top Immediate Remediation Priorities

### P0 — Stop Immediate Exploitation (Critical & Edge-Exposed High)
1. **Lock down `docker-compose.yml` & RabbitMQ/Redis (`SEC-026`)**: Remove host `ports:` bindings for `redis` (`6379`), `rabbitmq` (`5672`/`15672`), and direct service ports (`8000`, `8001`, `8002`, `8080`). Replace `guest:guest` with strong secret credentials and enforce Redis `requirepass`.
2. **Authenticate & Block `/api/v1/scraping/*` (`SEC-010`, `SEC-027`)**: Deny `/api/v1/scraping` at Nginx, enforce Admin JWT/`X-API-Key` inside `catalog-service`, and remove arbitrary `source_path` local file reads.
3. **Confine `/ingest-reviews` Paths & Split Keys (`SEC-023`)**: Remove caller-controlled `reviews_path` / `catalog_path` / `chroma_dir` inputs and isolate ingestion credentials from inference (`/score-prompt`).
4. **Fix Reflected XSS / Open Redirect in `/share/{laptop_id}` (`SEC-011`)**: Use a fixed canonical `PUBLIC_BASE_URL` instead of `X-Forwarded-Host`/`X-Forwarded-Proto`, and replace `!r` with safe `json.dumps` + HTML/script escaping.
5. **Switch `users-service` Compose to `Production` & Lock Hangfire (`SEC-001`)**: Remove `ASPNETCORE_ENVIRONMENT=Development` from `docker-compose.yml` and add Admin-only `IDashboardAuthorizationFilter` to Hangfire.

### P1 — Harden Auth, Anti-Scraping, SSRF & Dependencies (High & Key Medium)
6. **Close Anti-Scraping & Nonce Bypasses (`SEC-012`, `SEC-027`)**: Add missing guards to `/catalog/laptops*` and `/recommendations/recommend` (or remove legacy routes), validate nonces prior to cache lookup, enable `REQUIRE_RECOMMEND_NONCE=true`, and strip untrusted `CF-Connecting-IP`/`X-Forwarded-For` headers (`SEC-003`, `SEC-012`).
7. **Harden `users-service` Auth & Cookies (`SEC-002`, `SEC-004`, `SEC-005`)**: Add per-account Redis login lockout, cap max password length (`<= 128`), enforce full `(scheme, host, port)` origin checks on refresh/logout CSRF, and remove the hardcoded personal admin email from `appsettings.json`.
8. **Block SSRF in `PriceMonitorService` (`SEC-018`) & `ShareService` (`SEC-014`)**: Enforce `https://` + domain allowlist / public-IP validation prior to outbound fetches and disable unsafe redirects.
9. **Upgrade Vulnerable NuGet Packages (`SEC-008`) & Pin HF Commit SHAs (`SEC-024`)**: Upgrade `Newtonsoft.Json` (`11.0.1`), `System.Security.Cryptography.Pkcs`, and `MailKit`/`MimeKit`; pin `revision=<40-char-sha>` for `jinaai/jina-embeddings-v3` (`trust_remote_code=True`).

### P2 — Defense-in-Depth & Supply-Chain Governance (Medium & Low)
10. Tighten Nginx CORS (remove `*.ngrok*.app`, disable wildcard CORS in backend `CORSMiddleware` `SEC-013`/`SEC-021`/`SEC-027`), add `security-headers.conf` to `location /`, pass `ssl.create_default_context()` to SMTP `starttls()` (`SEC-020`), run `users-service` container as non-root (`SEC-009`), enforce Bandit/Trivy CI failure (`SEC-028`), generate hash-pinned Python lockfiles (`SEC-029`), sanitize `/health` errors (`SEC-016`, `SEC-025`), remove `X-Cache-Key` headers (`SEC-006`, `SEC-015`), and validate stored URL schemes (`SEC-007`).

---

## 4. Audit Coverage & Explicit Limitations

* **Runtime / Live Exploit Testing**: Not executed (audit was strictly static code, configuration, container, and dependency verification; no destructive exploits or live Docker attacks were run).
* **Python CVE Scanning**: Local `pip-audit` binary was absent in `.venv`; NuGet scanning ran live via `dotnet list package --vulnerable --include-transitive`, whereas Python dependency findings reflect manifest analysis (`requirements.txt` lack of pinning/lockfiles and missing CI `pip-audit` on 2 of 3 Python services).
* **Excluded Files**: Unit tests, `.Designer.cs` EF files, >200 KB static JSON data dumps, `.env` secret files, and local gitignored `cookies.txt` were excluded from secret reading per read-only rules.
