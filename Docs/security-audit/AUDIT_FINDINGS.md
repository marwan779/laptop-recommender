# Consolidated Security Findings Register

*Findings are added and verified strictly using the mandatory SEC-XXX schema as each microservice and infrastructure layer is audited.*


---

## SEC-001: Unauthenticated Hangfire Dashboard & OpenAPI Exposure via `Development` Environment
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `users-service` (`Users.Api`, Deployment Config)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Api/Program.cs:52-56`
  * `docker-compose.yml:126`
* **Description**: `docker-compose.yml` explicitly configures `ASPNETCORE_ENVIRONMENT=Development` for `users-service`. In `Users.Api/Program.cs`, `if (app.Environment.IsDevelopment())` maps `/openapi/v1.json` and enables `app.UseHangfireDashboard("/hangfire")` without registering an authentication or role-based `IDashboardAuthorizationFilter`.
* **Attack Scenario / Exploitability**: Because `UseHangfireDashboard` relies on Hangfire's default `LocalRequestsOnlyAuthorizationFilter`, any local host process, sidecar, SSRF request originating from loopback/trusted internal path, or forwarded request if proxy headers are later trusted can access `/hangfire` without authentication or `Admin` role verification to view queued/failed job arguments (including user email addresses, notification bodies, feedback descriptions, and Slack payloads) and manually trigger/re-enqueue background jobs. Additionally, `Development` disables mandatory `Secure` cookies (`SEC-004`) and enables verbose `Debug` logging (`LoggerConfig.cs:35`).
* **Evidence**:
  * `docker-compose.yml:126`: `- ASPNETCORE_ENVIRONMENT=Development`
  * `Program.cs:52-56`: `if (app.Environment.IsDevelopment()) { app.MapOpenApi(); app.UseHangfireDashboard("/hangfire"); }`
* **Impact**: Unauthorized disclosure of PII and background job state, ability to trigger/delete background jobs in Hangfire, and full API schema disclosure via `/openapi/v1.json`.
* **Remediation**:
  1. Set `ASPNETCORE_ENVIRONMENT=Production` in `docker-compose.yml` (override only via local override compose files).
  2. Protect `/hangfire` with an explicit `[Authorize(Roles = "Admin")]` or custom `IDashboardAuthorizationFilter` verifying authenticated Admin claims, or disable the dashboard entirely in API containers.
* **Verification Guidance**: Set `ASPNETCORE_ENVIRONMENT=Production` and verify `GET /hangfire` and `GET /openapi/v1.json` return `404` or `401/403` without Admin credentials.

---

## SEC-002: Missing Login Brute-Force Protection, Email Enumeration, & Unbounded Password Length
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `users-service` (`AuthService`, `AuthController`, `PasswordHasher`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Application/Features/Auth/Services/AuthService.cs` (`RegisterAsync`, `LoginAsync`)
  * `services/users-service/src/Users.Api/Areas/Users/Controllers/AuthController.cs`
  * `services/users-service/src/Users.Infrastructure/Security/PasswordHasher.cs:9-21`
* **Description**:
  1. **No Account Lockout / Credential-Stuffing Controls**: `AuthService.LoginAsync` tracks neither failed login counters nor temporary lockout/exponential backoff per account. While Nginx enforces `5r/m` on `/api/v1/users/auth/`, port `8080` is directly published on the host in `docker-compose.yml` (`8080:8080`), allowing attackers who reach the service directly (or rotate IPs behind Nginx) to perform unlimited password guessing.
  2. **Account Enumeration on Registration**: `AuthService.RegisterAsync` explicitly returns HTTP `409 Conflict` (`"An account with this email already exists."`), enabling unauthenticated attackers to enumerate valid accounts (such as the seeded admin email from `appsettings.json`).
  3. **CPU DoS via Unbounded Password Length**: `AuthService` enforces only minimum length (`>= 8`) with no upper bound before calling ASP.NET Core Identity's `PasswordHasher<User>` (PBKDF2-HMAC-SHA512), allowing very large password strings to consume excessive CPU per request.
* **Attack Scenario / Exploitability**: An attacker probes `POST /api/v1/users/auth/register` to confirm whether target emails exist, then runs high-rate password spraying against `:8080/api/v1/users/auth/login` or sends multi-megabyte password strings to exhaust worker CPU.
* **Evidence**: Observed in `AuthService.cs` (`RegisterAsync` 409 Conflict response, `LoginAsync` direct `passwordHasher.Verify` without failure tracking or max password length validation) and `PasswordHasher.cs:9-21`.
* **Impact**: Account takeover via credential stuffing/brute force, user email enumeration, and denial of service via PBKDF2 CPU exhaustion.
* **Remediation**: Enforce a maximum password length (e.g., `<= 128` characters) in `RegisterRequest`/`LoginRequest` and `AuthService`; add distributed per-account failed-attempt lockout/backoff in Redis; add ASP.NET Core `RateLimiter` inside `Users.Api`; and return generic responses on registration/recovery flows where privacy is required.
* **Verification Guidance**: Issue 10 rapid failed login attempts for a single account directly against `:8080` and confirm HTTP `429`/`423` lockout triggers; submit a 100 KB password and confirm HTTP `400` validation rejection prior to hashing.

---

## SEC-003: Spoofable `X-Forwarded-For` Client IP Trust Across Middleware and Controllers
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `users-service` (`CorrelationIdMiddleware`, `FeedbackController`, `AuthController`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Api/Middleware/CorrelationIdMiddleware.cs:82-95`
  * `services/users-service/src/Users.Api/Areas/Users/Controllers/FeedbackController.cs:55-68`
  * `services/users-service/src/Users.Api/Areas/Users/Controllers/AuthController.cs:227-240`
* **Description**: Three separate `ResolveClientIp` implementations manually parse `Request.Headers["X-Forwarded-For"]` and trust the leftmost comma-separated token unconditionally without validating whether the TCP peer is a trusted reverse proxy or using ASP.NET Core `UseForwardedHeaders` with `KnownProxies`/`KnownNetworks`.
* **Attack Scenario / Exploitability**: Any client connecting directly to port `8080` (or sending forged `X-Forwarded-For` headers when a proxy appends rather than replaces) can spoof `client_ip` in `CorrelationIdMiddleware`, security auth logs, and `FeedbackController` honeypot alerts—and can inject arbitrary unvalidated text into log fields (`clientIp={ClientIp}`).
* **Evidence**:
  * `CorrelationIdMiddleware.cs:84-92`: `var forwardedFor = context.Request.Headers["X-Forwarded-For"].FirstOrDefault(); ... var first = forwardedFor.Split(',', 2)[0].Trim(); return first;`
  * `FeedbackController.cs:57-65`: identical unvalidated first-element parsing.
* **Impact**: Security audit trail tampering, IP attribution spoofing, and log injection risk.
* **Remediation**: Remove custom `ResolveClientIp` helpers; configure ASP.NET Core `ForwardedHeadersMiddleware` in `Program.cs` with explicit `KnownNetworks`/`KnownProxies` (restricted to the Nginx/Docker reverse proxy subnet) and use `HttpContext.Connection.RemoteIpAddress`.
* **Verification Guidance**: Send `X-Forwarded-For: 1.2.3.4` directly to `:8080` from an untrusted host and verify logged `client_ip` records the actual socket IP rather than `1.2.3.4`.

---

## SEC-004: Weak Refresh/Logout CSRF Origin Check & Conditional Cookie `Secure` Flag
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `users-service` (`AuthController`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Api/Areas/Users/Controllers/AuthController.cs:180-182, 202-225`
* **Description**:
  1. `AppendRefreshCookie` sets `Secure = Request.IsHttps || !hostEnvironment.IsDevelopment()`. Because `Users.Api` listens on HTTP `:8080` without `UseForwardedHeaders` and `docker-compose.yml` runs in `Development`, `lr_refresh_token` is issued without the `Secure` attribute.
  2. `IsSameOriginRequest()` allows cookie-authenticated `POST /refresh` and `POST /logout` requests whenever BOTH `Origin` and `Referer` headers are absent (`return true`), and when present, validates ONLY `originUri.Host` against `Request.Host.Host` (`StringComparison.OrdinalIgnoreCase`), ignoring URI scheme (`http` vs `https`) and port (`80` vs `8080` vs another local service).
* **Attack Scenario / Exploitability**: Over cleartext HTTP or a sibling port/scheme on the same host (e.g., compromised app or MITM on `http://target` sending a form/fetch with `Origin: http://target:9000` or stripped Referer), `IsSameOriginRequest()` permits state-changing token rotation/logout.
* **Evidence**:
  * `AuthController.cs:180-182`: `HttpOnly = true, Secure = Request.IsHttps || !hostEnvironment.IsDevelopment(), SameSite = SameSiteMode.Lax`
  * `AuthController.cs:202-225`: host-only comparison and `return true` fallback when both `Origin` and `Referer` are missing.
* **Impact**: Downgraded cookie transport protection in `Development`/HTTP setups and bypassable origin-based CSRF mitigation on cookie refresh/logout flows.
* **Remediation**: Require exact `(scheme, host, port)` origin allowlist validation matching `CORS`/frontend origin settings when cookie auth is used, deny missing `Origin`/`Referer` when relying on cookies (unless an explicit non-cookie `RefreshToken` JSON body was supplied), and enforce `Secure = true` in non-localhost deployments with proper `X-Forwarded-Proto` proxy trust.
* **Verification Guidance**: Issue `POST /api/v1/users/auth/refresh` with cookie `lr_refresh_token` and `Origin: http://localhost:9999` (different port/scheme) and confirm it is rejected with `403`.

---

## SEC-005: Hardcoded Personal Admin Seed Email & Default Weak Credentials in Config
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `users-service` (`appsettings.json`, `AdminSeederHostedService`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Api/appsettings.json:19-31, 54-59`
  * `services/users-service/src/Users.Infrastructure/Persistence/Seeding/AdminSeederHostedService.cs:51-87`
* **Description**: `Users.Api/appsettings.json` commits a personal admin email (`"Email": "marwanmohamed3337@gmail.com"`, `"FullName": "Marwan Mohamed"`) under `AdminSeed` (`Enabled: true`), as well as default RabbitMQ credentials (`"UserName": "guest"`, `"Password": "guest"`) and `"AllowedHosts": "*"`. On every startup, `AdminSeederHostedService` queries `Users` for that configured email and automatically promotes any matching user account to `Role.AdminRoleId`, activates it, and sets `EmailVerified = true`.
* **Attack Scenario / Exploitability**: First, committing the production/operator Admin email in source exposes the exact high-privilege login identifier for targeted credential stuffing and phishing. Second, if an environment runs with `AdminSeed:Enabled=true` and `AdminSeed:Password` unset (`AdminSeederHostedService.cs:81-87` skips creation when password is empty), if a user registers with the configured `AdminSeed:Email` and the service subsequently restarts, `AdminSeederHostedService.cs:51-78` unconditionally promotes that existing user row to `Admin` and marks `EmailVerified = true` without verifying password provenance!
* **Evidence**:
  * `appsettings.json:54-59`: `"AdminSeed": { "Enabled": true, "Email": "marwanmohamed3337@gmail.com", "FullName": "Marwan Mohamed", "Password": "" }`
  * `AdminSeederHostedService.cs:51-76`: promotes `existingUser` matching `normalizedEmail` to `Role.AdminRoleId` even when `AdminSeed:Password` was not used to create it.
* **Impact**: Admin login identifier disclosure and conditional privilege escalation to `Admin` if `AdminSeed:Email` can be registered prior to a service restart while `AdminSeed:Password` is blank.
* **Remediation**: Set `AdminSeed:Enabled=false` and empty `Email`/`FullName` in `appsettings.json` (inject via deployment secrets only); require `AdminSeed:Password` before promoting or creating; restrict `AllowedHosts` in production; and remove default `guest/guest` RabbitMQ credentials from base config.
* **Verification Guidance**: Confirm `appsettings.json` contains no real operator email or default broker credentials, and test that `AdminSeederHostedService` refuses promotion unless explicitly configured with bootstrap secrets.

---

## SEC-006: Internal Cache Key Disclosure (`X-Cache-Key`) & Plaintext PII Logging
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `users-service` (`ResponseCacheMiddleware`, `AuthController`, `SmtpEmailSender`, Email Jobs)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Api/Middleware/ResponseCacheMiddleware.cs:65, 90, 150-157`
  * `services/users-service/src/Users.Infrastructure/Email/SmtpEmailSender.cs:20-23, 54-57`
  * `services/users-service/src/Users.Infrastructure/Jobs/SendFeedbackEmailJob.cs:25-28, 43-47`
  * `services/users-service/src/Users.Infrastructure/Jobs/SendPriceAlertEmailJob.cs:29-33`
* **Description**:
  1. `ResponseCacheMiddleware` sets the `X-Cache-Key` HTTP response header containing `users:{userId}:{routePrefix}:{sha256}`, exposing internal Redis key schemas and user UUIDs in proxy/browser logs and responses.
  2. `AuthController`, `SmtpEmailSender`, `SendFeedbackEmailJob`, and `SendPriceAlertEmailJob` log user email addresses and email subjects in plaintext at `Information` log level.
* **Attack Scenario / Exploitability**: Anyone with read access to reverse proxy logs, browser telemetry, CDN caches, or centralized application logs harvests user email addresses and internal Redis cache key structures.
* **Evidence**: `ResponseCacheMiddleware.cs:65,90` (`context.Response.Headers["X-Cache-Key"] = cacheKey;`), `SmtpEmailSender.cs:55` (`"Sent email [to={ToEmail}, subject={Subject}]"`).
* **Impact**: Unnecessary PII leakage into centralized logs and internal storage key exposure.
* **Remediation**: Remove `X-Cache-Key` (and `X-Cache-Lookup-Time-Ms`) headers outside local diagnostics, and mask/hash emails before writing to application logs.
* **Verification Guidance**: Inspect `GET /api/v1/users/wishlist` headers and application stdout logs to verify no `X-Cache-Key` header or raw email addresses appear.

---

## SEC-007: Missing URI Scheme Validation on Stored URL Fields (`ThumbnailUrlSnapshot`, `PageUrl`)
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `users-service` (`WishlistItem`, `FeedbackReport`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Domain/Entities/WishlistItem.cs:86-96`
  * `services/users-service/src/Users.Domain/Entities/FeedbackReport.cs:126-140`
* **Description**: `WishlistItem.Create` stores `thumbnailUrlSnapshot` after only `.Trim()`, and `FeedbackReport.Create` stores `pageUrl` up to 500 characters after only `.Trim()`. Neither enforces an `http`/`https` scheme allowlist or relative-path constraint.
* **Attack Scenario / Exploitability**: An authenticated user saves a wishlist item with `thumbnailUrlSnapshot: "javascript:alert(1)"` or an anonymous user submits feedback with `pageUrl: "javascript:..."`, which is persisted and later returned to frontend or admin UIs; any consumer rendering these strings directly as `href`/`src` without defensive sanitization would become vulnerable to stored XSS.
* **Evidence**: `WishlistItem.cs:90` (`string.IsNullOrWhiteSpace(thumbnailUrlSnapshot) ? null : thumbnailUrlSnapshot.Trim()`), `FeedbackReport.cs:126-130`.
* **Impact**: Stored malicious URI payloads capable of triggering XSS in downstream UIs if rendered unescaped.
* **Remediation**: Validate `ThumbnailUrlSnapshot` and `PageUrl` using `Uri.TryCreate(..., UriKind.Absolute, out var uri)` allowing only `Uri.UriSchemeHttps` / `Uri.UriSchemeHttp` (or safe app-relative paths).
* **Verification Guidance**: Submit `POST /api/v1/users/wishlist` and `POST /api/v1/users/feedback` with `javascript:alert(1)` and confirm HTTP `400 Bad Request`.

---

## SEC-008: Vulnerable NuGet Dependencies in `users-service`
* **Severity**: High
* **Confidence**: Verified (via `dotnet list package --vulnerable --include-transitive`)
* **Service / Component**: `users-service` (`Users.Api`, `Users.Infrastructure`)
* **File(s) & Line Reference(s)**:
  * `services/users-service/src/Users.Infrastructure/Users.Infrastructure.csproj:9-19`
  * `services/users-service/src/Users.Api/Users.Api.csproj:10-16`
* **Description**: Running `dotnet list package --vulnerable --include-transitive` against `Users.Api` and `Users.Infrastructure` reported four vulnerable packages:
  * `Newtonsoft.Json 11.0.1` (Transitive in `Users.Infrastructure`) — **High** (`GHSA-5crp-9r3c-p9vr`)
  * `System.Security.Cryptography.Pkcs 8.0.1` (Transitive in `Users.Infrastructure`) & `9.0.0` (Transitive in `Users.Api`) — **High** (`GHSA-846f-f764-76mx`), **Moderate** (`GHSA-2fmv-rv2c-59x7`)
  * `MailKit 4.10.0` (Top-level in `Users.Infrastructure`) — **Moderate** (`GHSA-9j88-vvj5-vhgr`)
  * `MimeKit 4.10.0` (Transitive via `MailKit`) — **Moderate** (`GHSA-g7hc-96xr-gvvx`)
* **Attack Scenario / Exploitability**: Untrusted MIME/email inputs processed via MailKit/MimeKit, cryptographic PKCS parsing, or any dependency code paths deserializing via transitive `Newtonsoft.Json 11.0.1` trigger known CVEs (DoS / improper expression or MIME handling).
* **Evidence**: Direct `dotnet list package --vulnerable --include-transitive` execution output on `services/users-service/UsersService.slnx`.
* **Impact**: Denial of service and known dependency vulnerability exposure.
* **Remediation**: Upgrade `MailKit` (and `MimeKit`), add patched direct/transitive package constraints for `Newtonsoft.Json` (`>= 13.0.1`) and `System.Security.Cryptography.Pkcs` (`>= 9.0.x` / `10.0.x`), and re-run `dotnet list package --vulnerable --include-transitive` in CI.
* **Verification Guidance**: Run `dotnet list services/users-service/UsersService.slnx package --vulnerable --include-transitive` and confirm zero reported vulnerabilities.

---

## SEC-009: `users-service` Container Runs as `root`
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `users-service` Container Image
* **File(s) & Line Reference(s)**:
  * `services/users-service/Dockerfile:14-22`
* **Description**: The runtime stage uses `mcr.microsoft.com/dotnet/aspnet:10.0` and does not specify a non-root `USER` instruction before `ENTRYPOINT ["dotnet", "Users.Api.dll"]`.
* **Attack Scenario / Exploitability**: Any RCE or file-write vulnerability achieved within the `users-service` process executes with UID 0 (`root`) inside the container, easing post-exploitation persistence and increasing container breakout blast radius.
* **Evidence**: `services/users-service/Dockerfile:14-22` has no `USER` directive (unlike .NET 8+ `APP_UID` non-root best practice).
* **Impact**: Increased blast radius upon application compromise.
* **Remediation**: Add `USER $APP_UID` (built-in non-root user in .NET runtime images) or create an explicit unprivileged user in `services/users-service/Dockerfile`.
* **Verification Guidance**: Inspect running container `id` (`docker exec ... id`) or Dockerfile policy check (`dockerfile_security.rego`) to verify non-root UID.


---

## SEC-010: Unauthenticated Admin Scraping & Arbitrary Local JSON Read/Ingestion in `catalog-service`
* **Severity**: Critical
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/api/routes/scraping.py`, `app/services/review_intelligence_service.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/api/routes/scraping.py:32-167`
  * `services/catalog-service/app/services/review_intelligence_service.py:229-252`
* **Description**: Every endpoint under `/api/v1/scraping` (`POST /trigger`, `GET /pointers`, `GET /logs`, `POST /reviews/trigger`, `POST /reviews/ingest`) lacks authentication and authorization dependencies, despite `scraping.py` docstrings explicitly labeling them administrative endpoints. Furthermore, `POST /api/v1/scraping/reviews/ingest` passes the caller-supplied `source_path` straight to `Path(source_path)` without directory confinement (`ingest_from_file`), enabling arbitrary local file probing and ingestion, as well as arbitrary S3 key reads (`from_s3=True`), which overwrite live catalog review scores, pros/cons, and aspect metrics in PostgreSQL.
* **Attack Scenario / Exploitability**: An unauthenticated attacker reaching `:8000` (exposed on host in `docker-compose.yml`) or `/api/v1/scraping/` triggers expensive Playwright crawls (`POST /api/v1/scraping/trigger`), forces email alerts (`send_email=true`), probes arbitrary container filesystem paths via `source_path` (`404 FileNotFoundError` vs `500 JSONDecodeError`), or poisons catalog review scores via controlled S3/local paths.
* **Evidence**:
  * `scraping.py:32-49, 107-167`: zero `Depends(...)` auth checks on any route.
  * `review_intelligence_service.py:236-240`: `path = Path(source_path) if source_path else self.reviews_json_path; ... data = await asyncio.to_thread(self._read_json_file, path)`.
* **Impact**: Unauthenticated administrative control over scraping pipelines, compute/bandwidth DoS, catalog data integrity poisoning, and local file existence/JSON disclosure oracle.
* **Remediation**: Protect all `/api/v1/scraping/*` endpoints with strong Admin authentication (`X-API-Key` with constant-time compare or verified Admin JWT); remove client-supplied local filesystem `source_path` or restrict it strictly via `Path.resolve().is_relative_to(APPROVED_DATA_DIR)`; and block `/api/v1/scraping` at the Nginx edge gateway.
* **Verification Guidance**: Request `POST /api/v1/scraping/trigger` and `POST /api/v1/scraping/reviews/ingest` (`source_path="/etc/passwd"`) unauthenticated and verify HTTP `401/403`.

---

## SEC-011: Reflected XSS & Host-Header Open Redirect in `/share/{laptop_id}`
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/api/routes/share.py`, `app/domain/share/og_card.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/api/routes/share.py:15-20, 29-44`
  * `services/catalog-service/app/domain/share/og_card.py:159-162, 211-213`
* **Description**: `_resolve_base_url` trusts unvalidated `X-Forwarded-Host` and `X-Forwarded-Proto` headers verbatim to construct `base_url` (`f"{proto}://{host}"`). In `og_card.py:212`, `meta["redirect_url"]` is embedded inside a `<script>` tag using Python `!r` (`window.location.replace({meta["redirect_url"]!r});`), which escapes quotes/backslashes but **does not escape `</script>`** and **does not enforce `http`/`https` schemes**.
* **Attack Scenario / Exploitability**: An attacker crafts a request to `GET /share/<valid_laptop_id>` (or `/api/v1/share/<valid_laptop_id>`) with `X-Forwarded-Host: x</script><script>alert(document.domain)</script>` or `X-Forwarded-Host: evil.example` / `X-Forwarded-Proto: javascript`. Because `redirect_url` contains `</script>`, the browser closes the `<script>` element and executes arbitrary JavaScript in the origin of the app, or redirects the visitor to an attacker-controlled phishing domain.
* **Evidence**:
  * `share.py:16-20`: `host = request.headers.get("x-forwarded-host") or request.headers.get("host") ...; proto = request.headers.get("x-forwarded-proto") or request.url.scheme; return f"{proto}://{host}"`
  * `og_card.py:212`: `<script>window.location.replace({meta["redirect_url"]!r});</script>`
* **Impact**: Reflected Cross-Site Scripting (XSS) on the application origin and Open Redirect via Host/Forwarded headers.
* **Remediation**: Remove dynamic header-based `base_url` construction and configure an explicit canonical `PUBLIC_BASE_URL` setting (allowlisted `https://` origin); render JS variables using `json.dumps(...)` with `<`, `>`, `&` escaped (`\u003c`, `\u003e`, `\u0026`), or use an HTTP `302` / safe relative redirect `/?laptop=...`.
* **Verification Guidance**: Send `GET /share/<id>` with `X-Forwarded-Host: evil.com` and `X-Forwarded-Host: x</script><script>alert(1)</script>` and verify the HTML output uses only the configured canonical origin and contains no unescaped `<` in `<script>`.

---

## SEC-012: Anti-Scraping & Nonce Bypass via Legacy Aliases and Spoofable IP Headers
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`catalog.py`, `recommendations.py`, `anti_scraping.py`, `response_cache.py`, `config.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/api/routes/catalog.py:44-49, 147-158, 189-201`
  * `services/catalog-service/app/api/routes/recommendations.py:29-59`
  * `services/catalog-service/app/api/dependencies/anti_scraping.py:24-33, 118-130`
  * `services/catalog-service/app/core/config.py:50-51`
* **Description**:
  1. **Hidden Alias Guard Bypass**: The hidden schema routes `/api/v1/catalog/laptops`, `/api/v1/catalog/laptops/{laptop_id}`, and `/api/v1/catalog/laptops/{laptop_id}/price-history` omit the `dependencies=[Depends(...)]` enumeration guards present on `/api/v1/laptops*`. Similarly, `/api/v1/recommendations/recommend` omits `verify_recommendation_nonce` present on `/api/v1/recommendations`.
  2. **Middleware Order Bypass**: `ResponseCacheMiddleware` runs before route dependencies, returning cached `POST /api/v1/recommendations` responses even when `X-Recommend-Token` is missing or invalid.
  3. **Spoofable IP Extraction & Weak Defaults**: `_extract_client_ip` blindly trusts client-supplied `CF-Connecting-IP` and `X-Real-IP` headers; `require_recommend_nonce` defaults to `False`; and `recommend_nonce_secret` has a hardcoded fallback `"dev-recommend-nonce-secret-change-in-prod"`.
* **Attack Scenario / Exploitability**: Scrapers target `/api/v1/catalog/laptops/{id}` and `/api/v1/recommendations/recommend` (or spoof `CF-Connecting-IP: 192.0.2.X` on every call) to enumerate the entire catalog and invoke expensive TOPSIS/AI scoring without hitting Redis distinct-key limits or nonce verification.
* **Evidence**: Verified directly in `catalog.py:44-49, 147-158, 189-201`, `recommendations.py:47-53`, `anti_scraping.py:24-33`, and `config.py:50-51`.
* **Impact**: Complete bypass of behavioral anti-scraping controls and request-proof protections.
* **Remediation**: Apply the exact same anti-scraping and nonce dependencies to all legacy aliases (or remove legacy aliases); enforce nonce/auth checks in middleware/router level before cache lookup; trust `CF-Connecting-IP`/`X-Real-IP` only from verified proxy CIDRs; require `recommend_nonce_secret` via environment secret with no weak default in non-dev modes.
* **Verification Guidance**: Rapidly query >30 distinct laptops on `/api/v1/catalog/laptops/{id}` and verify HTTP `429`; issue `POST /api/v1/recommendations/recommend` without `X-Recommend-Token` when nonce enforcement is enabled and confirm HTTP `403`.

---

## SEC-013: Overly Permissive CORS Configuration Allowing Wildcard Origin with Credentials
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/main.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/main.py:115-122`
* **Description**: `CORSMiddleware` is configured with `allow_origins=["*"]`, `allow_credentials=True`, `allow_methods=["*"]`, and `allow_headers=["*"]`.
* **Attack Scenario / Exploitability**: Any third-party website can perform cross-origin API requests against `catalog-service` (including `:8000` directly and any credentialed/browser-exposed endpoints) and read responses across origins without origin restriction.
* **Evidence**: `main.py:115-122`: `allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"]`.
* **Impact**: Weakened browser cross-origin isolation enabling malicious sites to interact with the API on behalf of users/internal networks.
* **Remediation**: Restrict `allow_origins` to an explicit environment-configured frontend origin allowlist, disable `allow_credentials=True` unless cookie auth is required on `catalog-service`, and explicitly list permitted HTTP methods and headers.
* **Verification Guidance**: Send an `OPTIONS` / `GET` request with `Origin: https://evil.example` and verify `Access-Control-Allow-Origin` is not reflected or `*`.

---

## SEC-014: Unfiltered Outbound HTTP Requests (SSRF Risk) in OG Thumbnail Fetcher
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/services/share_service.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/services/share_service.py:107-112`
* **Description**: `ShareService.get_og_image` checks only that `detail.thumbnail_url` starts with `http://` or `https://` before issuing `httpx.AsyncClient(timeout=3.0, follow_redirects=True).get(detail.thumbnail_url)`. It performs no hostname allowlist check, private/loopback/link-local IP filtering (including DNS rebinding/redirect targets), or content-type validation prior to reading up to 5 MB.
* **Attack Scenario / Exploitability**: If a scraped store page, poisoned catalog ingestion payload, or compromised upstream URL points a laptop's `thumbnail_url` (or an external image CDN 302 redirect) to `http://169.254.169.254/latest/meta-data/` or internal Docker service endpoints (`http://users-service:8080/hangfire`), triggering `/share/{id}/og-image.jpg` causes `catalog-service` to issue server-side requests to internal targets.
* **Evidence**: `share_service.py:107-112`: `async with httpx.AsyncClient(timeout=3.0, follow_redirects=True) as client: resp = await client.get(detail.thumbnail_url)`.
* **Impact**: Server-Side Request Forgery (SSRF) against cloud metadata and internal microservices reachable from `catalog-service`.
* **Remediation**: Disable automatic redirects (`follow_redirects=False` or validate each redirect hop), resolve DNS and block RFC1918/loopback/link-local/CGNAT IPs (`ipaddress.ip_address(ip).is_global`), restrict to HTTPS image hosts allowlist where feasible, and validate `Content-Type: image/*`.
* **Verification Guidance**: Test `ShareService.get_og_image` with a `thumbnail_url` pointing to `http://127.0.0.1:8080/` or `http://169.254.169.254/` and confirm it is blocked prior to socket connection.

---

## SEC-015: Internal Cache Key Exposure & Unbounded Body Buffering in `ResponseCacheMiddleware`
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/api/middlewares/response_cache.py`, `app/main.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/api/middlewares/response_cache.py:71-75, 92-97, 122-125`
  * `services/catalog-service/app/main.py:121`
* **Description**: `ResponseCacheMiddleware` buffers the full request body of `POST /api/v1/recommendations` (`await request.body()`) without an explicit size limit and emits `X-Cache-Key` (exposed via CORS `expose_headers`) in HTTP responses.
* **Attack Scenario / Exploitability**: An attacker sending oversized payloads to `POST /api/v1/recommendations` forces in-memory buffering and SHA-256 hashing prior to Pydantic validation, and any HTTP client observes internal Redis cache key prefixes via `X-Cache-Key`.
* **Evidence**: `response_cache.py:71-74, 94, 124`, `main.py:121`.
* **Impact**: Elevated memory consumption per malicious POST request and unnecessary internal cache key schema exposure.
* **Remediation**: Enforce a strict request body size cap (at Nginx and FastAPI middleware) before reading `request.body()`, remove `X-Cache-Key` / `X-Cache-Lookup-Time-Ms` headers in production responses.
* **Verification Guidance**: Send a 10 MB `POST /api/v1/recommendations` body and confirm `413 Payload Too Large` before caching logic executes; check headers on `200 OK` for absence of `X-Cache-Key`.

---

## SEC-016: Raw Exception Exposure on `/health` & Weak Configuration Defaults
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/api/routes/health.py`, `app/core/config.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/api/routes/health.py:13-17`
  * `services/catalog-service/app/core/config.py:12-13, 17, 37`
* **Description**: `/health` catches database exceptions and returns `f"unhealthy: {exc}"` in the JSON response body (`HTTP 200`), leaking driver/connection hostnames and internal error details. `Settings` defaults `environment="development"`, `debug=True`, `database_url="postgresql+asyncpg://postgres:postgres@localhost:5432/..."`, and `rabbitmq_url="amqp://guest:guest@localhost:5672/"`.
* **Attack Scenario / Exploitability**: During DB outages or connection errors, unauthenticated callers probing `/health` gain internal infrastructure details (Postgres host/port/role), while `HTTP 200` masks service degradation from health monitors.
* **Evidence**: `health.py:16-26` (`except Exception as exc: db_status = f"unhealthy: {exc}" ... return {"status": "ok", ...}`), `config.py:12-17, 37`.
* **Impact**: Internal error detail disclosure and insecure-by-default runtime settings if env overrides are omitted.
* **Remediation**: Log detailed exceptions server-side and return generic `"unhealthy"` with `HTTP 503` on `/health`; default `debug=False` and `environment="production"`; fail fast when production DB/broker secrets are missing.
* **Verification Guidance**: Simulate DB failure and confirm `/health` returns `503` with `{"database": "unhealthy"}` and no stack/host text.

---

## SEC-017: Unescaped SQL `LIKE` Wildcards in Catalog Search Query
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `catalog-service` (`app/repositories/laptop_repository.py`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/app/repositories/laptop_repository.py:436-447`
* **Description**: `list_laptops_cursor_paginated` builds the universal keyword `search` filter via `term = f"%{search.lower().strip()}%"` and `.like(term)` across 6 text columns without escaping `%` or `_` wildcard metacharacters or limiting string length.
* **Attack Scenario / Exploitability**: An unauthenticated attacker sends repeated `GET /api/v1/laptops?search=%_%_%_%...` requests with long wildcard strings, causing expensive multi-column pattern matching across all catalog rows (`LIKE` wildcard DoS). (All queries remain parameterized, so SQL injection is not possible.)
* **Evidence**: `laptop_repository.py:436-447`.
* **Impact**: Minor database CPU amplification / query slowdown under abusive search queries.
* **Remediation**: Escape `%`, `_`, and `\` before wrapping in `%...%` (with `escape="\\"`), cap `search` length (`max_length=120`) in FastAPI `Query(...)`, and ensure trigram indexes (`pg_trgm`) support search columns.
* **Verification Guidance**: Query `GET /api/v1/laptops?search=%` and verify `%` matches literal `%` characters (or returns empty) rather than dumping all rows as a wildcard.


---

## SEC-018: Unvalidated `product_url` Enabling SSRF in Price Monitor Endpoint and Consumer
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `scraper-service` (`app/price_monitor/models.py`, `app/price_monitor/service.py`, `app/api/routes/price_monitor.py`)
* **File(s) & Line Reference(s)**:
  * `services/scraper-service/app/price_monitor/models.py:21-25`
  * `services/scraper-service/app/price_monitor/service.py:56-98`
  * `services/scraper-service/app/services/messaging_consumer.py:245-268`
* **Description**: `PriceCheckItem.product_url` is typed as an unconstrained `str` without scheme restrictions, domain allowlisting, or private/link-local IP blocking. Both the HTTP endpoint `POST /api/v1/price-monitor/check` and RabbitMQ handler `handle_check_prices_command` feed `item.product_url` directly into `curl_cffi.requests.AsyncSession.get(item.product_url, ...)` and echo `http_status` and `error_message` back to the caller / event bus.
* **Attack Scenario / Exploitability**: Any caller possessing `SCRAPER_API_KEY` (or reaching the service when `REQUIRE_API_KEY=false`, or injecting a `prices.check.command` message via unauthenticated RabbitMQ port `5672`) submits internal URLs such as `http://169.254.169.254/latest/meta-data/`, `http://users-service:8080/hangfire`, or `http://127.0.0.1:...` to probe internal network ports/services via returned `http_status` and `error_message`.
* **Evidence**:
  * `price_monitor/models.py:23`: `product_url: str = Field(...)`
  * `price_monitor/service.py:56-61, 83-98`: `resp = await session.get(item.product_url, ...)` returning `http_status` and `error_message`.
* **Impact**: Server-Side Request Forgery (SSRF) enabling internal service port scanning and metadata/internal endpoint probing.
* **Remediation**: Restrict `product_url` to `https://` URLs whose hostname matches configured retail storefront domains (`compumarts.com`, `sigma-computer.com`, `elbadrgroupeg.store`, etc.), disable redirects or re-validate redirect targets, and block non-public IP ranges (`ipaddress.ip_address(ip).is_global`) before establishing connections.
* **Verification Guidance**: Post a `PriceCheckItem` with `product_url="http://127.0.0.1:8000/health"` or `"http://169.254.169.254/"` and verify HTTP `400/422` validation rejection with no outbound request.

---

## SEC-019: Arbitrary Directory Write & Path Traversal via `output_dir` and `job_id`
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `scraper-service` (`ScrapeOrchestrator`, `ReviewCollectorService`)
* **File(s) & Line Reference(s)**:
  * `services/scraper-service/app/schemas/orchestrator.py:82-86`
  * `services/scraper-service/app/services/orchestrator.py:140, 322-324, 740-759`
  * `services/scraper-service/app/services/reviews/collector.py:71-73, 148-149, 201-206`
* **Description**:
  1. `ScrapeRequest.output_dir` accepts any filesystem path string without anchoring inside an allowed workspace directory. `ScrapeOrchestrator` calls `out_dir.mkdir(parents=True, exist_ok=True)` and writes JSON artifacts (`store_*.json`, `unified_catalog_latest.json`, `icecat_specs_cache.json`, `sovereign_extract_cache.json`) into `Path(request.output_dir)`—writing `unified_catalog_latest.json` and cache files even when `upload_to_bucket=True`.
  2. `build_local_path(job_id, self.local_output_dir)` constructs `output_dir / f"raw_chassis_reviews_{job_id}.json"` without validating `job_id` against path separators (`/` or `..`), allowing an injected AMQP `job_id` (`"x/../../escaped"`) to create directories and write JSON outside `LOCAL_REVIEWS_DIR`.
* **Attack Scenario / Exploitability**: A malicious or compromised API/AMQP caller supplies `output_dir="/app/..."` or `job_id="a/../../..."` to write/overwrite JSON files in arbitrary locations writable by UID `10001` (`app`), potentially clobbering configuration or state files.
* **Evidence**: `orchestrator.py:140,322-324,752-759`; `collector.py:71-73,201-205`.
* **Impact**: Arbitrary directory creation and JSON file overwrite within container permissions.
* **Remediation**: Validate `job_id` strictly (`^[a-zA-Z0-9_-]{1,64}$`), eliminate caller-specified arbitrary `output_dir` on HTTP requests or resolve strictly under a fixed base directory (`Path.resolve().is_relative_to(SAFE_OUTPUT_ROOT)`).
* **Verification Guidance**: Submit `output_dir="/tmp/../etc"` or `job_id="a/../../escape"` and confirm validation failure (`422` / rejected message).

---

## SEC-020: Missing TLS Certificate Verification in SMTP `STARTTLS` Client
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `scraper-service` (`app/common/email/service.py`)
* **File(s) & Line Reference(s)**:
  * `services/scraper-service/app/common/email/service.py:95-107`
* **Description**: `EmailService.send_email` calls `server.starttls()` with no `context` parameter when `smtp_port != 465` (including default port `587`). Verified directly against the runtime's Python `smtplib.SMTP.starttls` implementation, omitting `context` causes Python to instantiate `ssl._create_stdlib_context()`, which has `verify_mode=CERT_NONE` (`0`) and `check_hostname=False`.
* **Attack Scenario / Exploitability**: An active on-path network attacker (MITM) between `scraper-service` and the SMTP relay presents a self-signed or mismatched TLS certificate; `scraper-service` completes `STARTTLS` without error and transmits `smtp_user`, `smtp_password`, and report contents over the attacker-controlled session.
* **Evidence**:
  * `email/service.py:102`: `server.starttls()`
  * Verified runtime output: `ssl._create_stdlib_context()` -> `verify_mode: 0 check_hostname: False`.
* **Impact**: Potential interception of SMTP credentials and operational email reports via TLS MITM.
* **Remediation**: Pass `context=ssl.create_default_context()` explicitly to both `smtplib.SMTP_SSL(..., context=...)` and `server.starttls(context=ssl.create_default_context())`.
* **Verification Guidance**: Inspect `email/service.py` and test connecting to a self-signed test SMTP server expecting `ssl.SSLCertVerificationError`.

---

## SEC-021: Overly Permissive CORS Policy and Unconditional API Docs Exposure
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: `scraper-service` (`app/main.py`)
* **File(s) & Line Reference(s)**:
  * `services/scraper-service/app/main.py:87-105`
* **Description**: `CORSMiddleware` configures `allow_origins=["*"]`, `allow_credentials=True`, `allow_methods=["*"]`, and `allow_headers=["*"]`, and FastAPI registers `/docs` and `/redoc` unconditionally regardless of deployment environment.
* **Attack Scenario / Exploitability**: Any website can issue cross-origin requests to `scraper-service` (noting `APIKeyAuthMiddleware` still requires `X-API-Key` unless `REQUIRE_API_KEY=false`, in which case browser scripts on arbitrary domains can trigger scraping directly).
* **Evidence**: `main.py:91-92, 99-105`.
* **Impact**: Weakened browser cross-origin boundary and unnecessary OpenAPI/Swagger exposure in non-dev environments.
* **Remediation**: Restrict `allow_origins` to an explicit internal/admin origin list (or disable CORS entirely for backend-only service) and disable `docs_url`/`redoc_url`/`openapi_url` outside local development.
* **Verification Guidance**: Send `OPTIONS /api/v1/scrape` with `Origin: https://evil.example` and verify no permissive `Access-Control-Allow-Origin` header is returned.

---

## SEC-022: Unpinned HuggingFace Model Revisions (`"main"`) and Default Broker Credentials
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `scraper-service` (`nuextract.py`, `gliner_onnx.py`, `messaging_config.py`)
* **File(s) & Line Reference(s)**:
  * `services/scraper-service/app/pipeline/ai_fallback/nuextract.py:44, 87-99`
  * `services/scraper-service/app/pipeline/ai_fallback/gliner_onnx.py:55, 86-90`
  * `services/scraper-service/app/core/messaging_config.py:15`
* **Description**: `NuExtractONNXFallbackExtractor` and `GLiNERONNXFallbackExtractor` download HuggingFace model artifacts using `revision="main"` by default instead of pinned immutable commit SHAs. Additionally, `RabbitMQSettings` defaults to `amqp://guest:guest@localhost:5672/`.
* **Attack Scenario / Exploitability**: Although `nuextract.py` correctly passes `trust_remote_code=False`, loading mutable `main` model revisions allows silent upstream model/tokenizer weight replacement without integrity verification.
* **Evidence**: `nuextract.py:44`, `gliner_onnx.py:55`, `messaging_config.py:15`.
* **Impact**: Model supply-chain integrity drift and insecure default broker credentials if unconfigured.
* **Remediation**: Pin `NUEXTRACT_MODEL_REVISION` and `GLINER_MODEL_REVISION` to immutable 40-char Git commit SHAs (or pre-bake verified local artifacts in the container image) and require explicit AMQP credentials in production.
* **Verification Guidance**: Confirm model loaders specify exact commit hashes and `RabbitMQSettings` rejects default `guest/guest` outside local dev.


---

## SEC-023: Arbitrary Server Path Read/Write & State Replacement via `POST /ingest-reviews`
* **Severity**: Critical
* **Confidence**: Verified
* **Service / Component**: `ai-recommender-service` (`app/api/routes.py`, `app/api/schemas.py`)
* **File(s) & Line Reference(s)**:
  * `services/ai-recommender-service/app/api/schemas.py:38-47`
  * `services/ai-recommender-service/app/api/routes.py:128-242`
* **Description**: `IngestReviewsRequest` exposes `reviews_path`, `catalog_path`, and `chroma_dir` as arbitrary strings directly to HTTP callers. `_run_ingest_sync` creates parent directories (`Path(target_dedup_path).parent.mkdir(parents=True, exist_ok=True)`), reads and writes JSON/Markdown files (`youtube_gap_tasks.md`, `.enriched_b1.json`, `.deduplicated.json`) at those caller-controlled paths without directory confinement, opens arbitrary `chroma_dir` SQLite/Chroma paths, and mutates the live in-memory `LaptopRecommenderService` singleton (`_cached_catalog`, `collection`). Moreover, `/ingest-reviews` shares the exact same single `X-API-Key` credential used for `/score-prompt`.
* **Attack Scenario / Exploitability**: Anyone with `AI_RECOMMENDER_API_KEY` (or reaching the service when `REQUIRE_API_KEY=false`) sends crafted `reviews_path` / `catalog_path` / `chroma_dir` values (e.g., `../../...`) to probe/read JSON files, overwrite writable JSON/Markdown files inside the container, or replace the live ChromaDB review vectors and catalog memory state.
* **Evidence**:
  * `schemas.py:39-41`: `reviews_path: str = ...`, `catalog_path: str = ...`, `chroma_dir: str = CHROMA_DEFAULT_DIR`
  * `routes.py:137-156, 178-218`: direct `Path(...)` filesystem read/write and `chromadb.PersistentClient(path=req.chroma_dir)` with zero canonical path verification.
* **Impact**: Arbitrary file write/read (within container UID `10001` permissions) and complete vector database / recommendation poisoning.
* **Remediation**: Remove client-supplied filesystem paths from the HTTP API (use server-configured fixed directories or allowlisted filenames validated via `Path.resolve().is_relative_to(...)`), and split administrative ingestion credentials (`ADMIN_INGEST_API_KEY` or disable HTTP ingestion in favor of signed S3/RabbitMQ events) from read-only inference keys (`/score-prompt`).
* **Verification Guidance**: Call `POST /ingest-reviews` with `reviews_path="../../etc/passwd"` or `chroma_dir="/tmp/evil"` and confirm HTTP `400/422` validation rejection.

---

## SEC-024: Supply-Chain Code Execution via `trust_remote_code=True` Without Revision Pinning
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: `ai-recommender-service` (`app/infrastructure/jina_embedder.py`, `Dockerfile`)
* **File(s) & Line Reference(s)**:
  * `services/ai-recommender-service/app/infrastructure/jina_embedder.py:61-73`
  * `services/ai-recommender-service/Dockerfile:20`
* **Description**: Both the Docker build (`Dockerfile:20`) and `JinaV3EmbeddingFunction.__init__` (`jina_embedder.py:63, 71`) load `jinaai/jina-embeddings-v3` via `SentenceTransformer(..., trust_remote_code=True)` without specifying an immutable HuggingFace commit SHA (`revision="<40-hex-sha>"`). Although the runner stage sets `HF_HUB_OFFLINE=1` / `TRANSFORMERS_OFFLINE=1`, any Docker build or uncached invocation executes remote Python files (`modeling_*.py`, `configuration_*.py`) from the mutable `main` branch of the model repository.
* **Attack Scenario / Exploitability**: Upstream compromise or malicious modification of the `jinaai/jina-embeddings-v3` `main` branch on HuggingFace Hub injects arbitrary Python executed directly during CI/container image build (`RUN python -c ...`) or runtime fallback when `HF_HUB_OFFLINE` is overridden.
* **Evidence**: `jina_embedder.py:63, 71`: `trust_remote_code=True` without `revision=`; `Dockerfile:20`: `SentenceTransformer('jinaai/jina-embeddings-v3', trust_remote_code=True, truncate_dim=512)`.
* **Impact**: Arbitrary code execution during container build or model initialization if upstream repository is compromised.
* **Remediation**: Pin an exact immutable Git commit SHA (`revision="..."`) verified against trusted upstream checksums, verify cached snapshot hashes during build, and minimize/sandbox model pre-fetch steps.
* **Verification Guidance**: Inspect `jina_embedder.py` and `Dockerfile` to confirm `revision=<exact_40_char_sha>` is passed alongside every HuggingFace download call.

---

## SEC-025: Detailed Telemetry on Unauthenticated `/health`, Unbounded `user_text_prompt`, and Broker Defaults
* **Severity**: Low
* **Confidence**: Verified
* **Service / Component**: `ai-recommender-service` (`app/api/routes.py`, `app/api/schemas.py`, `app/core/messaging_config.py`)
* **File(s) & Line Reference(s)**:
  * `services/ai-recommender-service/app/api/routes.py:36-57, 96-99`
  * `services/ai-recommender-service/app/api/schemas.py:13, 27`
  * `services/ai-recommender-service/app/core/messaging_config.py:15`
* **Description**:
  1. `GET /health` is public (`DEFAULT_PUBLIC_PATHS = {"/health"}`) and returns `model_name`, `embedding_dim`, `chroma_collection_name`, `chroma_document_count`, `catalog_laptops_count`, `lru_cache_info`, and `process_ram_mb`.
  2. `ScorePromptRequest.user_text_prompt` and `RecommendRequest.user_text_prompt` lack `max_length` constraints before tokenization/Jina encoding.
  3. `RabbitMQSettings` defaults to `amqp://guest:guest@localhost:5672/`.
* **Attack Scenario / Exploitability**: Reconnaissance gathers exact ML stack/memory footprint unauthenticated via `/health`; authenticated callers or `catalog-service` proxies sending multi-megabyte `user_text_prompt` payloads trigger excessive embedding latency/memory spikes.
* **Evidence**: `routes.py:36-57`, `schemas.py:13, 27`, `messaging_config.py:15`.
* **Impact**: Operational reconnaissance disclosure and minor input DoS surface on prompt encoding.
* **Remediation**: Reduce `/health` to minimal `{"status": "ok"}` (move detailed stats behind authenticated `/metrics` or `/health/details`), add `max_length=1000` on `user_text_prompt`, and require explicit AMQP credentials in production.
* **Verification Guidance**: Query `GET /health` and confirm only status is returned; send a 50,000-char `user_text_prompt` and confirm HTTP `422`.


---

## SEC-026: Direct Host Exposure of Unauthenticated Infrastructure & Internal Services in Docker Compose
* **Severity**: Critical
* **Confidence**: Verified
* **Service / Component**: Infrastructure / Orchestration (`docker-compose.yml`)
* **File(s) & Line Reference(s)**:
  * `docker-compose.yml` (`ports:` bindings on `redis`, `rabbitmq`, `catalog-service`, `scraper-service`, `ai-recommender-service`, `users-service`; `RABBITMQ_DEFAULT_USER`/`PASS`; `ASPNETCORE_ENVIRONMENT=Development`)
* **Description**: `docker-compose.yml` publishes all internal infrastructure and backend microservice ports directly on host network interfaces (`0.0.0.0`): Redis (`6379` without authentication), RabbitMQ AMQP (`5672`) and Management UI (`15672`) with hardcoded `guest:guest`, and direct microservice APIs (`8000`, `8001`, `8002`, `8080`). Inter-service HTTP traffic also travels unencrypted over plain `http://`.
* **Attack Scenario / Exploitability**: Anyone able to reach host ports bypasses Nginx rate limits and allowlists completely: connecting directly to Redis (`6379`) to read/poison cached profiles/anti-scraping counters/inbox keys; connecting to RabbitMQ (`5672`/`15672` with `guest:guest`) to inject spoofed `laptop.price.changed.event`, `catalog.community_pro_con.approved`, `catalog.scrape.command`, `prices.check.command`, or `reviews.ready.event` messages (triggering emails, SSRF, S3 reads, and catalog writes); or hitting `:8000` / `:8080` directly to exploit unauthenticated routes and credential stuffing without gateway throttling.
* **Evidence**: Observed in `docker-compose.yml` (`ports` for `6379`, `5672`, `15672`, `8000`, `8001`, `8002`, `8080`; `RABBITMQ_DEFAULT_USER=guest`/`RABBITMQ_DEFAULT_PASS=guest`).
* **Impact**: Full bypass of edge controls, unauthenticated broker/cache compromise, cross-service event injection, and credential/data spoofing.
* **Remediation**: Remove host `ports:` mappings for `redis`, `rabbitmq`, and internal backend microservices (keep only `nginx` `:80`/`:443` public); enforce strong Redis `requirepass`/ACLs and non-default RabbitMQ credentials from secrets; and isolate services on internal-only Docker networks.
* **Verification Guidance**: Inspect `docker-compose ps` / `ss -tulnp` to confirm only `nginx` binds public host ports and Redis/RabbitMQ reject unauthenticated connections.

---

## SEC-027: Nginx Edge Gateway Exposes Admin Scraping Routes, Over-Permissive Ngrok CORS, & Missing Headers
* **Severity**: High
* **Confidence**: Verified
* **Service / Component**: Edge Gateway (`nginx/conf.d/default.conf`, `nginx/snippets/security-headers.conf`)
* **File(s) & Line Reference(s)**:
  * `nginx/conf.d/default.conf:1-200` (CORS regex, `/docs` allowlist, `$is_bad_bot`)
  * `nginx/conf.d/default.conf:202-331` (`/api/v1/recommendations`, `/api/v1/laptops`, `/api/`, `location /`)
* **Description**:
  1. **Admin Routes Proxied Publicly**: `location /api/` (`default.conf:274-308`) proxies `/api/v1/scraping/*` directly to `catalog_backend` with no IP allowlist or auth restriction, publicly exposing unauthenticated scraping & ingestion controls (`SEC-010`).
  2. **Rate-Limit Bypass on Legacy Aliases**: `/api/v1/recommendations/recommend` and `/api/v1/catalog/laptops*` do not match `location = /api/v1/recommendations` (`10r/m`) or `location ^~ /api/v1/laptops` (`30r/m`), falling through to `location /api/` (`20r/s` = `1200r/m`).
  3. **Over-Permissive Credentialed CORS**: The CORS origin regex dynamically reflects arbitrary `*.ngrok-free.app` and `*.ngrok.app` origins (including `http://`) with `Access-Control-Allow-Credentials: true`.
  4. **Missing Security Headers on Root SPA & No TLS/HSTS**: `location /` (`default.conf:318-331`) omits `include /etc/nginx/snippets/security-headers.conf;`, and `OPTIONS` blocks drop server-level headers. Gateway serves plain HTTP `:80` without TLS or HSTS.
* **Attack Scenario / Exploitability**: An external attacker calls `POST /api/v1/scraping/trigger` via port `80`, floods legacy routes at `20r/s`, or hosts a malicious page at `https://evil.ngrok-free.app` to perform credentialed CORS calls against authenticated users' sessions.
* **Evidence**: Verified directly in `nginx/conf.d/default.conf:202-331` and prior inspection of lines `1-200`.
* **Impact**: Public exposure of admin endpoints, gateway rate-limit bypass, and credentialed CORS abuse from arbitrary ngrok tunnels.
* **Remediation**: Explicitly `deny all` (or restrict to internal VPN/admin auth) on `/api/v1/scraping`; match legacy aliases in strict rate-limit blocks or remove them; restrict CORS regex strictly to owned production origins (`localhost` only in local dev overrides); include `security-headers.conf` on `location /`; and terminate TLS with HSTS in production.
* **Verification Guidance**: Request `GET /` and verify `X-Frame-Options`/`CSP` headers; send `Origin: https://attacker.ngrok-free.app` and verify `Access-Control-Allow-Origin` is omitted; request `POST /api/v1/scraping/trigger` via Nginx `:80` and verify `403`/`404`.

---

## SEC-028: Weak CI/CD Security Gates (`|| true` / `exit-code: '0'`), Unpinned Action Tags, & Broad Workflow Permissions
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: CI/CD Pipelines (`.github/workflows/scraper_service_ci.yaml`, `.github/workflows/deploy_scraper_service.yaml`)
* **File(s) & Line Reference(s)**:
  * `.github/workflows/scraper_service_ci.yaml:1-120` (Bandit `|| true`, tag-pinned actions)
  * `.github/workflows/scraper_service_ci.yaml:233-258` (`trivy-action` `exit-code: '0'` before `docker push`)
  * `.github/workflows/deploy_scraper_service.yaml:1-136` (workflow-level `contents: write`, tag-pinned actions, IAM Role ARN)
* **Description**:
  1. Bandit SAST runs with `|| true`, silently ignoring Python security findings.
  2. Container image Trivy scan runs with `exit-code: '0'` (`scraper_service_ci.yaml:242`), permitting images with `HIGH`/`CRITICAL` CVEs to be pushed to Docker Hub on `main`.
  3. All GitHub Actions are referenced via mutable major/minor tags (`@v4`, `@v6`, `@v7`, `@v0.36.0`) rather than immutable commit SHAs.
  4. `deploy_scraper_service.yaml` declares `permissions: contents: write` globally across workflow jobs rather than least-privilege per job, and there are no CI security/SCA workflows covering `catalog-service`, `users-service`, or `ai-recommender-service`.
* **Attack Scenario / Exploitability**: Vulnerable or maliciously tampered code/dependencies pass CI without failing Bandit or Trivy image gates and get pushed to production registry tags (`:edge`, `:${{ github.sha }}`), while tag-pinned third-party actions increase GitHub Actions supply-chain compromise risk.
* **Evidence**: `.github/workflows/scraper_service_ci.yaml:242` (`exit-code: '0'`), Bandit `|| true`, and workflow action refs.
* **Impact**: Unblocked deployment of vulnerable images, silent SAST bypass, and CI supply-chain exposure.
* **Remediation**: Enforce non-zero exit codes on Bandit (`HIGH`/`CRITICAL`/`MEDIUM`) and Trivy container image scans (`exit-code: '1'`), pin all third-party actions to full 40-char commit SHAs, scope `permissions` per job (`contents: read` by default), and add CI security/SCA checks for all 4 microservices.
* **Verification Guidance**: Introduce a test Bandit/Trivy finding in a PR branch and confirm CI fails and blocks `packaging`/`push`.

---

## SEC-029: Unpinned Python Dependency Ranges & Incomplete SCA Coverage Across Microservices
* **Severity**: Medium
* **Confidence**: Verified
* **Service / Component**: Python Microservices (`catalog-service`, `scraper-service`, `ai-recommender-service`)
* **File(s) & Line Reference(s)**:
  * `services/catalog-service/requirements.txt`
  * `services/scraper-service/requirements.txt`
  * `services/ai-recommender-service/requirements.txt`
* **Description**: All three Python services specify open-ended minimum constraints (`>=`) in `requirements.txt` (e.g., `fastapi>=0.115.0`, `torch>=2.2.0`, `yt-dlp>=2024.8.0`, `chromadb>=0.5.0`) with no hash-verified lockfile (`requirements.lock` / `uv.lock` / `poetry.lock`). Combined with `scraper_service_ci.yaml` being the only CI workflow running `pip-audit`, `catalog-service`, `ai-recommender-service`, and `users-service` (`SEC-008`) lack automated CI vulnerability gating.
* **Attack Scenario / Exploitability**: Rebuilding containers over time resolves unvetted upstream releases, breaking reproducibility and risking accidental ingestion of newly compromised/malicious PyPI releases without lockfile hash validation.
* **Evidence**: Verified directly in `services/catalog-service/requirements.txt`, `services/scraper-service/requirements.txt`, and `services/ai-recommender-service/requirements.txt`.
* **Impact**: Non-reproducible container builds and unmonitored dependency CVE / supply-chain exposure across 3 of 4 services.
* **Remediation**: Generate exact pinned & SHA-256 hash-locked requirements (`pip-compile --generate-hashes` or `uv.lock`), run `pip install --require-hashes`, and add `pip-audit` / `dotnet list package --vulnerable` CI gates for every microservice.
* **Verification Guidance**: Confirm deterministic lockfiles exist for all services and CI runs vulnerability audits on all four services.
