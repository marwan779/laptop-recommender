package config

import "testing"

func TestLoad_ReadsEnvWithFallbacks(t *testing.T) {
	t.Setenv("SERVICE_NAME", "custom-notif")
	t.Setenv("ENVIRONMENT", "staging")
	t.Setenv("PORT", "9090")
	t.Setenv("LOG_LEVEL", "DEBUG")
	t.Setenv("INBOX_PROCESSING_TTL_SECONDS", "600")
	t.Setenv("INBOX_COMPLETED_TTL_SECONDS", "invalid")
	t.Setenv("RABBITMQ_PREFETCH_COUNT", "-5")
	t.Setenv("EMAIL_ENABLED", "yes")
	t.Setenv("SMTP_USE_STARTTLS", "0")
	t.Setenv("SLACK_NOTIFICATIONS_ENABLED", "invalid-bool")
	t.Setenv("PUBLIC_BASE_URL", "https://lappick.site")
	t.Setenv("SMTP_FROM_NAME", "laPick")

	cfg := Load()

	if cfg.ServiceName != "custom-notif" {
		t.Fatalf("expected ServiceName=custom-notif, got %q", cfg.ServiceName)
	}
	if cfg.Environment != "staging" || cfg.Port != "9090" {
		t.Fatalf("unexpected env/port: %s/%s", cfg.Environment, cfg.Port)
	}
	if cfg.LogLevel != "debug" {
		t.Fatalf("expected LogLevel=debug, got %q", cfg.LogLevel)
	}
	if cfg.InboxProcessingTTLSeconds != 600 {
		t.Fatalf("expected 600, got %d", cfg.InboxProcessingTTLSeconds)
	}
	if cfg.InboxCompletedTTLSeconds != 86400 {
		t.Fatalf("expected fallback 86400, got %d", cfg.InboxCompletedTTLSeconds)
	}
	if cfg.RabbitMQPrefetch != 10 {
		t.Fatalf("expected fallback 10, got %d", cfg.RabbitMQPrefetch)
	}
	if !cfg.EmailEnabled {
		t.Fatalf("expected EmailEnabled=true for 'yes'")
	}
	if cfg.SMTPUseSTARTTLS {
		t.Fatalf("expected SMTPUseSTARTTLS=false for '0'")
	}
	if cfg.SlackEnabled {
		t.Fatalf("expected SlackEnabled=false fallback")
	}
	if cfg.PublicBaseURL != "https://lappick.site" || cfg.EmailFromName != "laPick" {
		t.Fatalf("unexpected public base url or from name: %q / %q", cfg.PublicBaseURL, cfg.EmailFromName)
	}
}
