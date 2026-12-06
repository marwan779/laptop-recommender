# Notifications Service

Centralized Go notification consumer (`notifications-service`) responsible for rendering templates and delivering **Email (SMTP)** and **Slack (Block Kit Webhook)** notifications across the Lappick platform.

## Architecture

1. **RabbitMQ Consumer (`internal/messaging/rabbitmq.go`)**
   - Subscribes to `laptop_events` (`topic` exchange) using two durable queues:
     - `notifications.email.queue` bound to `notification.email.send`
     - `notifications.slack.queue` bound to `notification.slack.send`
   - Dead-letter topology: `laptop_events.dlx` → `notifications.dlq`.
   - Enforces concurrency caps (`RABBITMQ_PREFETCH_COUNT`), per-message timeouts (`NOTIFICATION_HANDLER_TIMEOUT_SECONDS`), and bounded retries (`RABBITMQ_MAX_RETRIES`).
2. **Fail-Closed Inbox Deduplication (`internal/cache/inbox.go`)**
   - Uses Redis (`SETNX`) to acquire a processing lease (`notifications:inbox:<event_id>`) before sending any notification, transitioning to `COMPLETED` on success.
   - Fails closed if Redis is unreachable (`ActionRetry`) so duplicate deliveries never double-send emails or Slack alerts.
3. **Renderers & Senders (`internal/email/`, `internal/slack/`)**
   - Permanent payload, template, `4xx` webhook (except `429`), and `5xx` SMTP errors route immediately to `notifications.dlq`.

## Event Contract (`EventEnvelope`)

```json
{
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "event_type": "notification.email.send",
  "timestamp": "2026-12-06T12:00:00Z",
  "correlation_id": "corr-123",
  "payload": {}
}
```

### Email Payloads (`notification.email.send`)

```json
{
  "to_email": "user@example.com",
  "to_name": "Omar",
  "template_id": "email_verification",
  "template_data": {}
}
```

Supported `template_id` values:
- `email_verification` (`recipient_name`, `preferred_language`, `verification_url`, `expires_in_minutes`)
- `price_alert` (`full_name`, `preferred_language`, `canonical_id`, `laptop_title`, `change_type`, `old_price_egp`, `new_price_egp`, `cheapest_store`, `in_stock`)
- `feedback_admin_alert` (`admin_name`, `report_id`, `category`, `title`, `description`, `reporter_email`, `laptop_title_snapshot`)
- `feedback_reviewed` (`recipient_name`, `preferred_language`, `report_id`, `category`, `title`, `status`, `admin_notes`, `laptop_title_snapshot`)
- `pros_cons_reviewed` (`recipient_name`, `preferred_language`, `suggestion_id`, `canonical_id`, `laptop_title_snapshot`, `point_type`, `original_text`, `status`, `approved_text_en`, `approved_text_ar`, `admin_notes`)
- `scraper_finished` (`target_name`, `target_type`, `target_key`, `status`, `mode`, `scraped_count`, `skipped_count`, `duration_seconds`, `latest_pointers`, `until_model`, `storage_key`, `error_message`, `timestamp`)
- `scraper_batch` (`batch_type`, `status`, `total_targets`, `total_scraped`, `total_skipped`, `duration_seconds`, `started_at`, `finished_at`, `targets`)

### Slack Payloads (`notification.slack.send`)

```json
{
  "template_id": "scraper_finished",
  "template_data": {}
}
```

Supported `template_id` values: `scraper_finished`, `scraper_batch`, `feedback_alert`, `price_alert`, `pros_cons_alert`, `catalog_awaiting_review`. Also accepts pre-built `text`/`blocks` or generic `title`/`message`/`severity`/`fields`.

## HTTP Endpoints

- `GET /health` — liveness check (`200 {"status":"healthy","service":"notifications-service"}`)
- `GET /ready` — readiness check verifying Redis + RabbitMQ (`200 ready` / `503 unready`)

## Running Unit Tests

```bash
go test -v -race ./...
```
