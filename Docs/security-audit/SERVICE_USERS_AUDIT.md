# Service Security Audit Report — `users-service`

**Stack**: .NET 10 / ASP.NET Core Web API (`Users.Api`, `Users.Application`, `Users.Domain`, `Users.Infrastructure`)  
**Scope Audited**: Controllers, Middlewares, Auth & Token Services, Domain Entities, EF Core Repositories & Migrations/Seeding, Hangfire Background Jobs, MailKit SMTP, Slack Webhook Notifier, RabbitMQ Consumer/Publisher, Redis Caching, Configuration, Dockerfile, NuGet Dependencies.

---

## 1. Security Architecture & Trust Boundaries

* **Authentication & Token Lifecycle**: JWT Bearer HMAC-SHA256 (`JwtTokenGenerator`) with 30-minute access tokens and 7-day refresh tokens (`SHA-256` hashed in Postgres, rotated with reuse detection in `AuthService.RefreshAsync`). Refresh tokens are issued both in the JSON response body and in an `HttpOnly` cookie (`lr_refresh_token`, path `/api/v1/users/auth`, `SameSite=Lax`).
* **Authorization Boundaries**: `[Authorize]` enforces authentication on `WishlistController`, `NotificationsController`, `ProsConsSuggestionsController`, and `FeedbackController.GetMyReports`; `[Authorize(Roles = "Admin")]` protects `AdminController`. All user-owned queries scope by `GetCurrentUserId()` (`ClaimTypes.NameIdentifier` / `sub`).
* **Internal & External Trust Boundaries**:
  * **Inbound HTTP (`:8080`)**: Reached via Nginx (`/api/v1/users/`) AND exposed directly on host port `8080` in `docker-compose.yml`.
  * **Inbound AMQP (`laptop_events` / `laptop.price.changed.event`)**: Consumed by `RabbitMqConsumerBackgroundService` -> `LaptopPriceChangedConsumerProcessor` using inbox deduplication and Hangfire job enqueueing.
  * **Outbound Integrations**: PostgreSQL (`Npgsql`), Redis (`StackExchange.Redis`), RabbitMQ (`RabbitMQ.Client`), SMTP (`MailKit`), Slack Incoming Webhook (`SlackWebhookNotifier`).

---

## 2. Inspected Attack Surfaces & Verification Summary

| Domain | Result | Key Observations |
| :--- | :--- | :--- |
| **Authentication & Session** | **Findings Identified** | No brute-force lockout/throttling in `AuthService.LoginAsync`; 409 email enumeration in `RegisterAsync`; no password max length cap prior to PBKDF2 hashing; cookie `Secure` disabled in `Development`; weak `IsSameOriginRequest` CSRF check. (`SEC-002`, `SEC-004`) |
| **Admin / Debug Endpoints** | **Findings Identified** | `docker-compose.yml` runs `users-service` in `Development`, enabling `/openapi/v1.json` and `/hangfire` without custom authentication filter (`LocalRequestsOnlyAuthorizationFilter` only). (`SEC-001`) |
| **Authorization & IDOR** | **Hardened (with caveats)** | All `WishlistController`, `NotificationsController`, `ProsConsSuggestionsController`, and `FeedbackController` (`mine`) queries filter strictly by JWT `sub`/`NameIdentifier` UUID; `AdminController` enforces `[Authorize(Roles = "Admin")]` and blocks self-demotion/self-deactivation or removing the last active Admin. |
| **SQL Injection** | **No Vulnerability Found** | Searched all `*.cs` files for `FromSql`, `ExecuteSql`, `SqlQuery`, `CommandText` — zero matches; all persistence queries use parameterized EF Core LINQ. |
| **Input Validation & XSS/URI Risks** | **Findings Identified** | `WishlistItem.ThumbnailUrlSnapshot` and `FeedbackReport.PageUrl` accept arbitrary URL schemes (e.g., `javascript:`, `data:`); `EmailBodyBuilder` properly HTML-encodes user strings via `WebUtility.HtmlEncode` and URL-encodes `CanonicalId`; `SlackMessageBuilder` escapes `mrkdwn` syntax. (`SEC-007`) |
| **Logging, Headers & Seeding** | **Findings Identified** | Unvalidated `X-Forwarded-For` IP spoofing in `CorrelationIdMiddleware` & `FeedbackController`; `ResponseCacheMiddleware` leaks internal cache key & user UUID in `X-Cache-Key` header; plaintext user emails logged; personal admin seed email hardcoded in `appsettings.json`. (`SEC-003`, `SEC-005`, `SEC-006`) |
| **Dependencies & Container** | **Findings Identified** | 4 vulnerable NuGet packages identified via `dotnet list package --vulnerable --include-transitive`; container runs as `root`. (`SEC-008`, `SEC-009`) |

---

## 3. Service Findings Index

* **SEC-001 (High)**: Unauthenticated Hangfire Dashboard & OpenAPI Exposure via `Development` Mode in Docker Compose (`Users.Api/Program.cs`, `docker-compose.yml`)
* **SEC-002 (High)**: Missing Login Brute-Force / Account Lockout Protection, Email Enumeration, & Unbounded Password Hashing DoS (`AuthService.cs`, `AuthController.cs`)
* **SEC-003 (Medium)**: Untrusted `X-Forwarded-For` Client IP Trust Without Trusted Proxy Validation (`CorrelationIdMiddleware.cs`, `FeedbackController.cs`)
* **SEC-004 (Medium)**: Weak Refresh/Logout CSRF Origin Validation & Non-HTTPS Cookie Flag in Development (`AuthController.cs`)
* **SEC-005 (Medium)**: Personal Admin Seed Email & Default Weak Credentials Committed in `appsettings.json` (`Users.Api/appsettings.json`, `AdminSeederHostedService.cs`)
* **SEC-006 (Low)**: Internal Redis Cache Key & User UUID Disclosure via `X-Cache-Key` Header + Plaintext Email Logging (`ResponseCacheMiddleware.cs`, `AuthController.cs`, `SmtpEmailSender.cs`)
* **SEC-007 (Low)**: Missing URI Scheme Validation on Stored `ThumbnailUrlSnapshot` and `PageUrl` Fields (`WishlistItem.cs`, `FeedbackReport.cs`)
* **SEC-008 (High)**: Known Vulnerable NuGet Packages in `Users.Infrastructure` / `Users.Api` (`Newtonsoft.Json 11.0.1`, `System.Security.Cryptography.Pkcs 8.0.1/9.0.0`, `MailKit 4.10.0`, `MimeKit 4.10.0`)
* **SEC-009 (Medium)**: `users-service` Docker Container Executes as `root` (`services/users-service/Dockerfile`)

*(Full finding details, line-level evidence, attack scenarios, and remediation steps are recorded in `security-audit/AUDIT_FINDINGS.md`.)*
